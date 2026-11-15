from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parent
frames = root / 'frames'
times = [0, .25, .55, .8, 1.05, 1.3, 1.55, 1.8, 2.05, 2.4, 3.0, 3.96]
tw, th, label = 480, 270, 30
sheet = Image.new('RGB', (tw * 3, (th + label) * 4), '#e8e3d9')
draw = ImageDraw.Draw(sheet)
for i, t in enumerate(times):
    im = Image.open(frames / f'frame-{round(t*24):03d}.png').convert('RGB').resize((tw, th), Image.Resampling.LANCZOS)
    x, y = (i % 3) * tw, (i // 3) * (th + label)
    sheet.paste(im, (x, y))
    draw.text((x + 10, y + th + 6), f'{t:.2f}s', fill='#181818')
sheet.save(root / 'preview-contact-sheet.jpg', quality=92)
