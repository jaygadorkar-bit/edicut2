import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedPacketSink,
  Input,
  Output,
  WEBM,
  WebMOutputFormat,
} from "mediabunny";
import { loadSeekableReviewVoice, prepareReviewVoice } from "./review-voice-media.client";

const opusSilence = Uint8Array.of(0xf8, 0xff, 0xfe);

async function liveVoiceRecording() {
  const target = new BufferTarget();
  const output = new Output({ target, format: new WebMOutputFormat({ appendOnly: true }) });
  const audio = new EncodedAudioPacketSource("opus");
  output.addAudioTrack(audio, {
    decoderConfig: { codec: "opus", sampleRate: 48_000, numberOfChannels: 1 },
  });
  await output.start();
  for (let i = 0; i < 120; i++) {
    await audio.add(new EncodedPacket(opusSilence, "key", i * 0.02, 0.02));
  }
  await output.finalize();
  return new Blob([target.buffer!], { type: "audio/webm" });
}

afterEach(() => vi.unstubAllGlobals());

describe("voice recording seek metadata", () => {
  it("turns streamed WebM into a seekable recording without changing the encoded audio", async () => {
    const blob = await liveVoiceRecording();
    using original = new Input({ source: new BlobSource(blob), formats: [WEBM] });
    expect(await original.getDurationFromMetadata()).toBeNull();

    const prepared = await prepareReviewVoice(blob);
    expect(prepared.durationMs).toBe(2400);
    using repaired = new Input({ source: new BlobSource(prepared.blob), formats: [WEBM] });
    expect(await repaired.getDurationFromMetadata()).toBeCloseTo(2.4, 2);
    const track = await repaired.getPrimaryAudioTrack();
    const packet = await new EncodedPacketSink(track!).getPacket(1.5);
    expect(packet?.timestamp).toBeCloseTo(1.5, 2);
    expect(packet?.data).toEqual(opusSilence);
    expect((await prepareReviewVoice(prepared.blob)).blob).toBe(prepared.blob);
  });

  it("repairs a saved clip from its authenticated URL and checks its recorded size", async () => {
    const blob = await liveVoiceRecording();
    const fetch = vi.fn().mockImplementation(() => new Response(blob));
    vi.stubGlobal("fetch", fetch);
    const path = "/api/project-reviews/project?projectVoice=note";
    const signal = new AbortController().signal;
    const repairedBlob = await loadSeekableReviewVoice(path, { bytes: blob.size, mime: blob.type }, signal);
    expect(fetch).toHaveBeenCalledWith(path, { mode: "same-origin", signal });
    using repaired = new Input({ source: new BlobSource(repairedBlob), formats: [WEBM] });
    expect(await repaired.getDurationFromMetadata()).toBeCloseTo(2.4, 2);
    await expect(loadSeekableReviewVoice(path, { bytes: blob.size - 1, mime: blob.type }, signal))
      .rejects.toThrow("Invalid voice recording response.");
  });
});
