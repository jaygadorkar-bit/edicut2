import {
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  MP4,
  Mp4OutputFormat,
  OGG,
  OggOutputFormat,
  Output,
  WEBM,
  WebMOutputFormat,
} from "mediabunny";
import { REVIEW_VOICE_MAX_BYTES } from "./project-review";

export async function prepareReviewVoice(blob: Blob, signal?: AbortSignal) {
  const input = new Input({ source: new BlobSource(blob), formats: [WEBM, MP4, OGG] });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("The recording has no audio track.");
    const duration = await track.getDurationFromMetadata();
    if (duration && Number.isFinite(duration) && duration > 0) {
      return { blob, durationMs: Math.round(duration * 1000) };
    }

    const codec = await track.getCodec();
    const decoderConfig = await track.getDecoderConfig();
    if (!codec || !decoderConfig) throw new Error("The recording format could not be read.");

    // MediaRecorder can write a live container. Copy the encoded audio and rebuild its seek metadata.
    const target = new BufferTarget();
    const format = blob.type === "audio/mp4"
      ? new Mp4OutputFormat()
      : blob.type === "audio/ogg"
        ? new OggOutputFormat()
        : new WebMOutputFormat();
    const output = new Output({ target, format });
    const source = new EncodedAudioPacketSource(codec);
    output.addAudioTrack(source, { decoderConfig });
    let start: number | undefined;
    let end = 0;
    await output.start();
    try {
      for await (const packet of new EncodedPacketSink(track).packets()) {
        signal?.throwIfAborted();
        start ??= packet.timestamp;
        const timestamp = packet.timestamp - start;
        end = Math.max(end, timestamp + packet.duration);
        await source.add(packet.clone({ timestamp }));
      }
      await output.finalize();
    } catch (error) {
      await output.cancel();
      throw error;
    }
    if (!target.buffer || !Number.isFinite(end) || end <= 0) {
      throw new Error("The recording has no playable audio.");
    }
    return {
      blob: new Blob([target.buffer], { type: blob.type }),
      durationMs: Math.round(end * 1000),
    };
  } finally {
    input.dispose();
  }
}

export async function loadSeekableReviewVoice(
  src: string,
  { bytes, mime }: { bytes: number; mime: string },
  signal: AbortSignal,
) {
  if (!Number.isSafeInteger(bytes) || bytes < 16 || bytes > REVIEW_VOICE_MAX_BYTES) {
    throw new Error("Invalid voice recording size.");
  }
  const response = await fetch(src, { mode: "same-origin", signal });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("The voice recording could not be loaded.");
  }
  const reader = response.body.getReader();
  const data = new Uint8Array(bytes);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > bytes) throw new Error("Invalid voice recording response.");
      data.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (offset !== bytes) throw new Error("The voice recording is incomplete.");
  signal.throwIfAborted();
  return (await prepareReviewVoice(new Blob([data], { type: mime }), signal)).blob;
}
