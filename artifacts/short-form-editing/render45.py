"""Rebuild the 45s promo while keeping picture, narration and music independent."""
from pathlib import Path
import argparse
import subprocess

ROOT = Path(__file__).resolve().parent
FFMPEG = Path(r'C:\Users\USER\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe')
parser = argparse.ArgumentParser()
parser.add_argument('--editing-start', type=float, default=12.75)
parser.add_argument('--publishing-start', type=float, default=27.0)
parser.add_argument('--captions', default='captions45-final.ass')
parser.add_argument('--picture-only', action='store_true')
args = parser.parse_args()
s2 = round(args.editing_start * 24) / 24
s3 = round(args.publishing_start * 24) / 24
if not (12 < s2 < s3 < 32):
    raise ValueError('Invalid story section boundaries')
record_length = s2 - 3.25
edit_length = s3 + .75 - s2
return_start = s3 + 9.25
return_length = 41.5 - return_start
common = 'scale=640:360:flags=lanczos,setsar=1,format=yuv420p'
filters = [
    '[0:v]split=2[record_src][return_src]',
    '[1:v]split=2[intro_src][edit_src]',
    f'[intro_src]trim=0:4.5,setpts=PTS-STARTPTS,fps=24,{common},settb=AVTB[intro]',
    f'[record_src]trim=start=4:end=15,setpts=(PTS-STARTPTS)*{record_length / 11:.10f},fps=24,tpad=stop_mode=clone:stop_duration=1,trim=duration={record_length:.8f},{common},settb=AVTB[record]',
    f'[edit_src]trim=0:15,setpts=(PTS-STARTPTS)*{edit_length / 15:.10f},fps=24,tpad=stop_mode=clone:stop_duration=1,trim=duration={edit_length:.8f},{common},settb=AVTB[edit]',
    f'[2:v]trim=0:9.75,setpts=PTS-STARTPTS,fps=24,{common},settb=AVTB[publish]',
    f'[return_src]trim=start=11:end=15,setpts=(PTS-STARTPTS)*{return_length / 4:.10f},fps=24,tpad=stop_mode=clone:stop_duration=1,trim=duration={return_length:.8f},{common},settb=AVTB[return]',
    f'[3:v]trim=0:4,setpts=PTS-STARTPTS,fps=24,{common},settb=AVTB[logo]',
    '[intro][record]xfade=transition=smoothleft:duration=0.5:offset=4[chapter1]',
    f'[chapter1][edit]xfade=transition=fade:duration=0.75:offset={s2:.8f}[chapter2]',
    f'[chapter2][publish]xfade=transition=smoothleft:duration=0.75:offset={s3:.8f}[chapter3]',
    f'[chapter3][return]xfade=transition=fade:duration=0.5:offset={return_start:.8f}[chapter4]',
    '[chapter4][logo]xfade=transition=fade:duration=0.5:offset=41,trim=duration=45,fps=24[out]',
]
filter_path = ROOT / 'picture45.ffscript'
filter_path.write_text(';\n'.join(filters), encoding='utf-8')
command = [str(FFMPEG), '-hide_banner', '-loglevel', 'warning', '-y']
for name in ['clip45-01-recording.mp4', 'clip45-02-editing.mp4', 'clip45-03-publishing.mp4', 'logo-outro-45s.mp4']:
    command += ['-i', name]
command += ['-filter_complex', filter_path.read_text(encoding='utf-8'), '-map', '[out]', '-an', '-t', '45', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'edicut-promo-45s-picture.mp4']
subprocess.run(command, cwd=ROOT, check=True)
if not args.picture_only:
    captions = ROOT / args.captions
    if not captions.is_file():
        raise FileNotFoundError(captions)
    subprocess.run([str(FFMPEG), '-hide_banner', '-loglevel', 'warning', '-y', '-i', 'edicut-promo-45s-picture.mp4', '-i', 'promo-mix-45s.wav', '-map', '0:v:0', '-map', '1:a:0', '-vf', f'ass={captions.name}', '-t', '45', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', 'edicut-promo-45s.mp4'], cwd=ROOT, check=True)
print(f'Rendered 45s; editing starts {s2:.3f}s, publishing starts {s3:.3f}s, logo starts 41.000s')
