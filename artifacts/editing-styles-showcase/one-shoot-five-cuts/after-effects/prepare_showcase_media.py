"""Build luma mattes, the tracking pass, and graphics for the After Effects cut."""

import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import gaussian_filter1d
import torch


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SOURCES = ROOT / 'media' / 'videos' / 'Edicut — One Shoot, Five Cuts'
ASSETS = HERE / 'assets'
MATTES = (
    'Creator_raising_camera_lens_ab833a4b',
    'Creator_and_guest_recording_podcast_665f5364',
    'Creator_speaking_on_podcast_126f7eae',
)
TRACK_SOURCE = 'Camera_orbits_tracking_plate_95b833d7'


def source(path):
    capture = cv2.VideoCapture(str(SOURCES / f'{path}.mp4'))
    if not capture.isOpened():
        raise RuntimeError(f'Cannot read {path}')
    return capture


@torch.inference_mode()
def matte(model, name):
    capture = source(name)
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    expected = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    output = ASSETS / f'{name}-luma.mov'
    partial = output.with_stem(output.stem + '-partial')
    ffmpeg = subprocess.Popen([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo',
        '-pix_fmt', 'gray', '-video_size', f'{width}x{height}', '-r', '24',
        '-i', 'pipe:0', '-an', '-c:v', 'prores_ks', '-profile:v', '1',
        '-pix_fmt', 'yuv422p10le', str(partial),
    ], stdin=subprocess.PIPE)
    state = [None] * 4
    count = 0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            frame_tensor = torch.from_numpy(rgb).permute(2, 0, 1).unsqueeze(0).float() / 255
            _, alpha, *state = model(frame_tensor, *state, 0.4375)
            alpha = np.clip((alpha[0, 0].numpy() - 0.025) / 0.945, 0, 1)
            ffmpeg.stdin.write(np.rint(alpha * 255).astype(np.uint8).tobytes())
            count += 1
    finally:
        capture.release()
        ffmpeg.stdin.close()
        result = ffmpeg.wait()
    if result != 0 or count != expected:
        raise RuntimeError(f'Failed matte encode for {name}: {count}/{expected} frames')
    partial.replace(output)
    print(f'{name}: {count} matte frames', flush=True)


def lens_track():
    capture = source(TRACK_SOURCE)
    _, frame = capture.read()
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    roi = np.zeros_like(gray)
    cv2.ellipse(roi, (633, 375), (123, 112), 0, 0, 360, 255, -1)
    positions = []
    center = np.array([640.0, 383.0], dtype=float)
    features = cv2.goodFeaturesToTrack(gray, 90, 0.014, 7, mask=roi)
    last = gray
    frame_number = 0
    while frame is not None:
        positions.append(center.copy())
        ok, frame = capture.read()
        if not ok:
            break
        frame_number += 1
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        tracked, status, _ = cv2.calcOpticalFlowPyrLK(last, gray, features, None, winSize=(27, 27), maxLevel=3)
        back, reverse_status, _ = cv2.calcOpticalFlowPyrLK(gray, last, tracked, None, winSize=(27, 27), maxLevel=3)
        error = np.linalg.norm((features - back).reshape(-1, 2), axis=1)
        keep = (status.ravel() == 1) & (reverse_status.ravel() == 1) & (error < 1.2)
        before = features[keep].reshape(-1, 2)
        after = tracked[keep].reshape(-1, 2)
        if len(before) < 5:
            raise RuntimeError(f'Track lost at frame {frame_number}')
        center += np.median(after - before, axis=0)
        features = tracked[keep].reshape(-1, 1, 2)
        if frame_number % 8 == 0 or len(features) < 15:
            roi.fill(0)
            cv2.ellipse(roi, tuple(np.rint(center).astype(int)), (108, 104), 0, 0, 360, 255, -1)
            features = cv2.goodFeaturesToTrack(gray, 90, 0.014, 7, mask=roi)
        last = gray
    capture.release()
    path = np.round(gaussian_filter1d(np.array(positions), sigma=1.5, axis=0), 2)
    (ASSETS / 'lens-track.json').write_text(json.dumps(path.tolist()), encoding='utf-8')
    print(f'Lens: {len(path)} tracked frames', flush=True)


def graphics():
    icons = ROOT / 'apps' / 'web' / 'public' / 'icons'
    original = Image.open(icons / 'edicut-logo.png').convert('RGBA')
    svg = (icons / 'edicut-logo.svg').read_text(encoding='utf-8')
    svg = svg.replace('#C90F20', '#FFFFFF').replace('#000000', '#FFFFFF')
    svg_file = ASSETS / 'edicut-white.svg'
    svg_file.write_text(svg, encoding='utf-8')
    raster = ASSETS / 'edicut-white.png'
    command = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(svg_file), '-frames:v', '1', str(raster)]
    if subprocess.run(command, capture_output=True).returncode != 0:
        white = Image.new('RGBA', original.size, (255, 255, 255, 0))
        white.putalpha(original.getchannel('A'))
    else:
        white = Image.open(raster).convert('RGBA')
        white.load()
    white.crop(white.getchannel('A').getbbox()).save(raster)

    source_bg = ROOT / 'artifacts' / 'edicut-five-reasons-reel' / 'artwork-background.png'
    image = Image.open(source_bg).convert('RGB')
    bg = ImageOps.fit(image, (1920, 1080), Image.Resampling.LANCZOS, centering=(0.5, 0.48))
    bg.save(ASSETS / 'edicut-matte-texture.png')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', type=Path, required=True, help='Official RVM MobileNetV3 FP32 TorchScript file')
    args = parser.parse_args()
    ASSETS.mkdir(exist_ok=True)
    cv2.setNumThreads(2)
    torch.set_num_threads(6)
    graphics()
    lens_track()
    model = torch.jit.freeze(torch.jit.load(str(args.model), map_location='cpu').eval())
    for name in MATTES:
        matte(model, name)


if __name__ == '__main__':
    main()
