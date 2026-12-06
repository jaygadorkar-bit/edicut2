"""Make stereo transition foley and a speech-free edit of the existing score."""

from pathlib import Path
import subprocess
import wave

import numpy as np
from scipy.signal import butter, sosfilt


HERE = Path(__file__).resolve().parent
OUTPUT = HERE / 'assets'
MUSIC = HERE.parent / 'audio' / 'quick-cut-music-bed.wav'
RATE = 48_000


def save(name, samples):
    pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2')
    with wave.open(str(OUTPUT / f'{name}.wav'), 'wb') as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(RATE)
        output.writeframes(pcm.tobytes())


def swoosh(seed, duration, center, direction, heft):
    time = np.arange(round(duration * RATE)) / RATE
    random = np.random.default_rng(seed)
    noise = random.standard_normal((len(time), 2))
    low = sosfilt(butter(3, (130, 720), btype='bandpass', fs=RATE, output='sos'), noise, axis=0)
    high = sosfilt(butter(3, (650, 3200), btype='bandpass', fs=RATE, output='sos'), noise, axis=0)
    air = sosfilt(butter(2, (2800, 7900), btype='bandpass', fs=RATE, output='sos'), noise, axis=0)
    mix = np.mean(low, axis=1) * .5 * heft + np.mean(high, axis=1) * .44
    envelope = np.exp(-.5 * ((time - center) / (.102 + .014 * heft)) ** 2)
    mix *= envelope
    tail = np.maximum(time - center, 0)
    thump = np.sin(2 * np.pi * (81 * tail - 18 * tail ** 2)) * np.exp(-tail * 22)
    mix += .22 * heft * thump
    pan = np.clip(.5 + direction * .34 * np.tanh((time - center) / .078), .1, .9)
    stereo = np.stack((np.sqrt(1 - pan) * mix, np.sqrt(pan) * mix), axis=1)
    stereo += air * (.15 * np.exp(-.5 * ((time - center - .027) / .083) ** 2))[:, None]
    fade = np.minimum(np.minimum(time / .031, (duration - time) / .070), 1)
    stereo *= fade[:, None]
    return stereo * (.50 / np.max(np.abs(stereo)))


def music_bed():
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(MUSIC), '-t', '42', '-ac', '2',
        '-ar', str(RATE), '-f', 'f32le', '-'
    ])
    samples = np.frombuffer(pcm, dtype='<f4').reshape(-1, 2)
    if len(samples) != 42 * RATE:
        raise ValueError('The score must cover the 42-second edit')
    t = np.arange(len(samples)) / RATE
    fades = np.interp(t, [0, .32, 40.86, 41.98, 42], [0, .93, .93, 0, 0])
    return samples * fades[:, None]


if __name__ == '__main__':
    OUTPUT.mkdir(exist_ok=True)
    save('instrumental-bed', music_bed())
    save('swoosh-rise', swoosh(1913, .61, .25, 1, 1.12))
    save('swoosh-fold', swoosh(871, .53, .21, -1, .84))
    save('swoosh-glide', swoosh(323, .67, .29, 1, .76))
