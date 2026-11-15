from __future__ import annotations
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "voiceover45-word-timestamps.json"
OUT = Path(__file__).resolve().parent


def ass_time(seconds: float) -> str:
    centiseconds = round(seconds * 100)
    hours, centiseconds = divmod(centiseconds, 360000)
    minutes, centiseconds = divmod(centiseconds, 6000)
    secs, cs = divmod(centiseconds, 100)
    return f"{hours}:{minutes:02}:{secs:02}.{cs:02}"


def line_break(tokens: list[str]) -> str:
    # Choose the split that gives the two lines similar visual widths and
    # keeps at least two words on each line whenever the phrase permits.
    # Strip inline ASS color tags when balancing, since they do not render.
    plain = [re.sub(r"\{[^}]*\}", "", token) for token in tokens]
    candidates = range(2, len(tokens) - 1)
    split = min(candidates, key=lambda i: abs(len(" ".join(plain[:i])) - len(" ".join(plain[i:]))))
    return " ".join(tokens[:split]) + r"\N" + " ".join(tokens[split:])


def main() -> None:
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    words = data["words"]
    captions = data["captions"]
    assert len(words) == 109
    display = [w["word"] for w in words]
    # Caption source provides editorial punctuation while timing source remains
    # authoritative for every spoken token and its exact onset/offset.
    for cap in captions:
        lo, hi = cap["word_start"], cap["word_end"]
        editorial = cap["text"]
        editorial_tokens = re.findall(r"\S+", editorial)
        if len(editorial_tokens) != hi - lo:
            raise ValueError(f"Caption token mismatch at {lo}:{hi}: {editorial_tokens}")
        for idx, token in enumerate(editorial_tokens, lo):
            punct = re.search(r"[^\w'-]+$", token)
            if punct:
                display[idx] += punct.group(0)

    # Keep the existing natural phrase boundaries; split the sole 8-word
    # editorial groups into balanced 4+4 units. Every phrase remains 4-7 words.
    groups: list[tuple[int, int]] = []
    for cap in captions:
        lo, hi = cap["word_start"], cap["word_end"]
        while hi - lo > 7:
            remaining = hi - lo
            take = remaining // 2 if remaining <= 10 else 7
            groups.append((lo, lo + take))
            lo += take
        groups.append((lo, hi))
    assert groups[0][0] == 0 and groups[-1][1] == len(words)
    assert all(4 <= hi - lo <= 7 for lo, hi in groups), [hi-lo for lo, hi in groups]

    for height, size, margin in ((1080, 60, 92), (720, 40, 61)):
        width = height * 16 // 9
        lines = [
            "[Script Info]",
            "Title: EdiCut 45s current-word karaoke captions (v4)",
            "ScriptType: v4.00+",
            f"PlayResX: {width}",
            f"PlayResY: {height}",
            "WrapStyle: 2",
            "ScaledBorderAndShadow: yes",
            "YCbCr Matrix: TV.709",
            "",
            "[V4+ Styles]",
            "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
            f"Style: Default,Arial,{size},&H00FFFFFF,&H0000FFFF,&H00401B0B,&H00000000,-1,0,0,0,100,100,0,0,1,{3 if height == 1080 else 2},{2 if height == 1080 else 1},2,80,80,{margin},1",
            "",
            "[Events]",
            "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text",
        ]
        for lo, hi in groups:
            phrase_words = display[lo:hi]
            phrase = line_break(phrase_words)
            for idx in range(lo, hi):
                start = words[idx]["start"] + data["caption_offset_seconds"]
                end = words[idx]["end"] + data["caption_offset_seconds"]
                active_tokens = phrase_words.copy()
                active_tokens[idx - lo] = r"{\c&H0000FFFF&}" + active_tokens[idx-lo] + r"{\c&H00FFFFFF&}"
                active_phrase = line_break(active_tokens)
                lines.append(f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Default,,0,0,0,,{active_phrase}")
                if idx + 1 < hi:
                    gap_end = words[idx + 1]["start"] + data["caption_offset_seconds"]
                    if gap_end > end + 0.015:
                        lines.append(f"Dialogue: 0,{ass_time(end)},{ass_time(gap_end)},Default,,0,0,0,,{phrase}")
        (OUT / f"captions-karaoke-{height}.ass").write_text("\n".join(lines) + "\n", encoding="utf-8")

if __name__ == "__main__":
    main()
