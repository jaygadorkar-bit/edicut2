"""Frame-based editorial illustrations for the Edicut Reel."""

from __future__ import annotations

import math
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps


FRAME_SIZE = 1080, 1920
BACKGROUND = Path(__file__).with_name("artwork-background.png")
ART_SIZE = 930, 765
ART_POSITION = 75, 307
SUPERSAMPLE = 2.0

# Soothing eucalyptus / sage-teal + warm ivory editorial palette
PAPER = "#f6f1e9"
SOFT_TEXT = "#d5d9df"
MUTED = "#9ba3ae"
QUIET = "#68707c"
EDGE = "#2f3640"
EDGE_BRIGHT = "#434c59"
DARK = "#161a20"
DARK_INNER = "#111419"
PANEL = "#1d2229"
ACCENT = "#78ada2"
ACCENT_SOFT = "#a7cfc7"
ACCENT_DEEP = "#4d7d74"
ACCENT_SURFACE = "#263f3a"
SAND = "#cbbba3"
INK = "#101216"


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return min(high, max(low, value))


def arrive(t: float, start: float, duration: float) -> float:
    return 1.0 - (1.0 - clamp((t - start) / duration)) ** 3


def spring(t: float, start: float, duration: float, damping: float = 5.2) -> float:
    """Damped spring curve with playful overshoot past 1.0 and smooth settle."""
    p = clamp((t - start) / duration)
    if p <= 0.0:
        return 0.0
    if p >= 1.0:
        return 1.0
    return 1.0 - math.exp(-damping * p) * math.cos(2.5 * math.pi * p)


def smooth(t: float, start: float, duration: float) -> float:
    p = clamp((t - start) / duration)
    return p * p * (3.0 - 2.0 * p)


def mix(start: float, end: float, progress: float) -> float:
    return start + (end - start) * progress


def hex_rgba(color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    color = color.lstrip("#")
    return int(color[0:2], 16), int(color[2:4], 16), int(color[4:6], 16), alpha


def blend_hex(c1: str, c2: str, t: float) -> str:
    t = clamp(t)
    r1, g1, b1, _ = hex_rgba(c1)
    r2, g2, b2, _ = hex_rgba(c2)
    return f"#{round(mix(r1, r2, t)):02x}{round(mix(g1, g2, t)):02x}{round(mix(b1, b2, t)):02x}"


@lru_cache(maxsize=1)
def artwork_background() -> Image.Image:
    with Image.open(BACKGROUND) as source:
        return ImageOps.fit(source.convert("RGBA"), FRAME_SIZE, Image.Resampling.LANCZOS)


@lru_cache(maxsize=1)
def studio_cinema_plate() -> Image.Image:
    """Pre-rendered atmospheric studio-lit 16:9 canvas for scene 2 crops."""
    w, h = 1100, 420
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = x / w, y / h

    # Deep slate-charcoal horizon gradient
    r = 18.0 + 14.0 * (1.0 - ny)
    g = 22.0 + 16.0 * (1.0 - ny)
    b = 27.0 + 18.0 * (1.0 - ny)

    # Warm champagne studio key bloom (left-center)
    g1 = np.exp(-(((nx - 0.30) / 0.28) ** 2 + ((ny - 0.38) / 0.42) ** 2) * 1.4)
    # Soothing sage-teal atmospheric fill (right)
    g2 = np.exp(-(((nx - 0.73) / 0.32) ** 2 + ((ny - 0.48) / 0.46) ** 2) * 1.3)
    # Soft soft-focus bokeh orbs
    bokeh = (
        0.55 * np.exp(-(((nx - 0.22) / 0.08) ** 2 + ((ny - 0.34) / 0.14) ** 2) * 2.2)
        + 0.45 * np.exp(-(((nx - 0.50) / 0.11) ** 2 + ((ny - 0.30) / 0.18) ** 2) * 2.0)
        + 0.50 * np.exp(-(((nx - 0.78) / 0.09) ** 2 + ((ny - 0.40) / 0.15) ** 2) * 2.1)
    )
    # Subtle soft horizon wave
    horizon = 0.58 + 0.07 * np.sin(nx * 4.4 + 0.4) + 0.04 * np.cos(nx * 7.8)
    ground = 1.0 / (1.0 + np.exp(-(ny - horizon) * 18.0))

    r = r + g1 * 64.0 + g2 * 26.0 + bokeh * 58.0
    g = g + g1 * 56.0 + g2 * 58.0 + bokeh * 62.0
    b = b + g1 * 44.0 + g2 * 56.0 + bokeh * 58.0

    # Deepen foreground silhouette subtly for editorial depth
    r = r * (1.0 - 0.42 * ground) + 12.0 * ground
    g = g * (1.0 - 0.40 * ground) + 15.0 * ground
    b = b * (1.0 - 0.38 * ground) + 19.0 * ground

    # Subtle horizontal anamorphic glint
    glint = np.exp(-((ny - 0.42) / 0.025) ** 2) * np.exp(-((nx - 0.46) / 0.36) ** 2)
    r += glint * 28.0
    g += glint * 34.0
    b += glint * 32.0

    rgb = np.clip(np.round(np.stack([r, g, b], axis=-1)), 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, "RGB").convert("RGBA")


@lru_cache(maxsize=1)
def color_grading_wheel() -> Image.Image:
    """Silky-smooth DaVinci-style perceptual color wheel with restrained studio gamut."""
    size = 360
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = (size - 1) / 2.0
    dx, dy = x - cx, y - cy
    dist = np.sqrt(dx * dx + dy * dy) / (size / 2.0)
    angle = (np.arctan2(dy, dx) + math.pi) / (2.0 * math.pi)

    # Ring between r=0.56 and r=0.92
    inner, outer = 0.54, 0.92
    ring_alpha = (
        np.clip((dist - (inner - 0.025)) / 0.025, 0.0, 1.0)
        * np.clip(((outer + 0.025) - dist) / 0.025, 0.0, 1.0)
    )

    # Smooth perceptual HSV -> RGB with refined muted studio saturation
    h6 = angle * 6.0
    sector = np.floor(h6).astype(np.int32) % 6
    f = h6 - np.floor(h6)
    sat = 0.44  # Restrained, classy cinema saturation (never harsh neon)
    val = 0.84
    p = val * (1.0 - sat)
    q = val * (1.0 - sat * f)
    t = val * (1.0 - sat * (1.0 - f))

    r = np.zeros_like(dist)
    g = np.zeros_like(dist)
    b = np.zeros_like(dist)
    for idx, (rv, gv, bv) in enumerate((
        (val, t, p), (q, val, p), (p, val, t),
        (p, q, val), (t, p, val), (val, p, q),
    )):
        mask = sector == idx
        r[mask] = rv[mask] if isinstance(rv, np.ndarray) else rv
        g[mask] = gv[mask] if isinstance(gv, np.ndarray) else gv
        b[mask] = bv[mask] if isinstance(bv, np.ndarray) else bv

    # Subtle radial luminance shading so ring feels dimensional
    radial = 0.82 + 0.18 * np.sin(np.clip((dist - inner) / (outer - inner), 0.0, 1.0) * math.pi)
    rgba = np.stack([
        np.clip(r * radial * 255.0, 0, 255),
        np.clip(g * radial * 255.0, 0, 255),
        np.clip(b * radial * 255.0, 0, 255),
        np.clip(ring_alpha * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


class Artwork:
    """Draw at 2x supersampling with soft ambient shadows and layered glass surfaces."""

    def __init__(self, font: Path):
        self.full_size = tuple(round(v * SUPERSAMPLE) for v in ART_SIZE)
        self.image = Image.new("RGBA", self.full_size, (0, 0, 0, 0))
        self.glow_scale = 0.25
        self.glow_size = tuple(max(1, round(v * self.glow_scale)) for v in ART_SIZE)
        self.glow_layer = Image.new("RGBA", self.glow_size, (0, 0, 0, 0))
        self.glow_pen = ImageDraw.Draw(self.glow_layer)
        self.pen = ImageDraw.Draw(self.image)
        self.font = str(font)

    @staticmethod
    def scaled(coords):
        return tuple(round(v * SUPERSAMPLE) for v in coords)

    def _glow_coords(self, coords):
        return tuple(round(v * self.glow_scale) for v in coords)

    def flush_glows(self, blur_radius: float = 9.0) -> None:
        if self.glow_layer.getbbox():
            blurred = self.glow_layer.filter(ImageFilter.GaussianBlur(blur_radius))
            upscaled = blurred.resize(self.full_size, Image.Resampling.BILINEAR)
            self.image = Image.alpha_composite(self.image, upscaled)
            self.pen = ImageDraw.Draw(self.image)
            self.glow_layer = Image.new("RGBA", self.glow_size, (0, 0, 0, 0))
            self.glow_pen = ImageDraw.Draw(self.glow_layer)

    def soft_shadow(self, box, radius=18, offset_y=12, spread=4, alpha=125, color=(5, 7, 10)):
        x0, y0, x1, y1 = box
        sbox = (x0 - spread, y0 + offset_y - spread * 0.5, x1 + spread, y1 + offset_y + spread)
        self.glow_pen.rounded_rectangle(
            self._glow_coords(sbox),
            max(1, round((radius + spread) * self.glow_scale)),
            fill=(*color, alpha),
        )

    def radial_glow(self, cx, cy, rx, ry, color=ACCENT, alpha=70):
        rgba = hex_rgba(color, alpha) if isinstance(color, str) else (*color[:3], alpha)
        self.glow_pen.ellipse(
            self._glow_coords((cx - rx, cy - ry, cx + rx, cy + ry)),
            fill=rgba,
        )

    def rect(self, box, fill, outline=None, radius=18, width=1.5):
        self.pen.rounded_rectangle(
            self.scaled(box),
            round(radius * SUPERSAMPLE),
            fill=fill,
            outline=outline,
            width=max(1, round(width * SUPERSAMPLE)),
        )

    def glass_card(self, box, radius=22, fill=DARK, outline=EDGE, width=1.5, shadow_alpha=125):
        self.soft_shadow(box, radius=radius, offset_y=12, spread=6, alpha=shadow_alpha)
        self.flush_glows(blur_radius=8.5)
        self.rect(box, fill=fill, outline=outline, radius=radius, width=width)
        # Subtle top specular edge inside card
        x0, y0, x1, _ = box
        inset = min(radius * 0.75, 22)
        self.line([(x0 + inset, y0 + 1.5), (x1 - inset, y0 + 1.5)], (255, 255, 255, 24), 1.2)

    def dot(self, x, y, radius, fill, outline=None, width=1):
        self.pen.ellipse(
            self.scaled((x - radius, y - radius, x + radius, y + radius)),
            fill=fill,
            outline=outline,
            width=max(1, round(width * SUPERSAMPLE)),
        )

    def line(self, points, fill, width=2):
        self.pen.line(
            [self.scaled(point) for point in points],
            fill=fill,
            width=max(1, round(width * SUPERSAMPLE)),
            joint="curve",
        )

    def polygon(self, points, fill):
        self.pen.polygon([self.scaled(point) for point in points], fill=fill)

    def paste_rgba(self, img: Image.Image, box, radius: float = 0):
        x0, y0, x1, y1 = self.scaled(box)
        w, h = max(1, x1 - x0), max(1, y1 - y0)
        resized = img.resize((w, h), Image.Resampling.LANCZOS)
        if radius > 0:
            mask = Image.new("L", (w, h), 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), round(radius * SUPERSAMPLE), fill=255)
            resized.putalpha(mask)
        self.image.alpha_composite(resized, (x0, y0))

    @staticmethod
    @lru_cache(maxsize=32)
    def typeface(font, size):
        return ImageFont.truetype(font, round(size * SUPERSAMPLE))

    def text(self, x, y, text, size=27, fill=PAPER, anchor="lm"):
        self.pen.text(
            self.scaled((x, y)),
            text,
            font=self.typeface(self.font, size),
            fill=fill,
            anchor=anchor,
        )

    def finish(self):
        return self.image.resize(ART_SIZE, Image.Resampling.LANCZOS)


def check_mark(a: Artwork, x: float, y: float, size: float, color=PAPER, scale: float = 1.0):
    s = size * scale
    a.line(
        [(x - s * 0.42, y + s * 0.02), (x - s * 0.08, y + s * 0.36), (x + s * 0.46, y - s * 0.36)],
        color,
        2.6,
    )


def viewfinder_brackets(a: Artwork, x: float, y: float, w: float, h: float, arm: float = 11.0, alpha: int = 105):
    col = (246, 241, 233, alpha)
    m = 10
    x0, y0, x1, y1 = x + m, y + m, x + w - m, y + h - m
    a.line([(x0, y0 + arm), (x0, y0), (x0 + arm, y0)], col, 1.4)
    a.line([(x1 - arm, y0), (x1, y0), (x1, y0 + arm)], col, 1.4)
    a.line([(x0, y1 - arm), (x0, y1), (x0 + arm, y1)], col, 1.4)
    a.line([(x1 - arm, y1), (x1, y1), (x1, y1 - arm)], col, 1.4)


def cubic_bezier(p0, p1, p2, p3, u: float) -> tuple[float, float]:
    inv = 1.0 - u
    return (
        inv**3 * p0[0] + 3 * inv**2 * u * p1[0] + 3 * inv * u**2 * p2[0] + u**3 * p3[0],
        inv**3 * p0[1] + 3 * inv**2 * u * p1[1] + 3 * inv * u**2 * p2[1] + u**3 * p3[1],
    )


def draw_cinema_viewport(a: Artwork, x: float, y: float, w: float, h: float,
                         crop_box: tuple[float, float, float, float], phase: float, radius: float = 12):
    plate = studio_cinema_plate()
    pw, ph = plate.size
    cx0, cy0, cx1, cy1 = crop_box
    # Subtle smooth drift across the studio plate
    shift_x = math.sin(phase * 0.55) * 0.025
    sx0 = int(clamp(cx0 + shift_x, 0.0, 0.85) * pw)
    sx1 = int(clamp(cx1 + shift_x, sx0 / pw + 0.1, 1.0) * pw)
    cropped = plate.crop((sx0, int(cy0 * ph), sx1, int(cy1 * ph)))
    a.paste_rgba(cropped, (x, y, x + w, y + h), radius=radius)
    a.rect((x, y, x + w, y + h), fill=None, outline=(255, 255, 255, 22), radius=radius, width=1.1)
    viewfinder_brackets(a, x, y, w, h, arm=min(w, h) * 0.075, alpha=95)


def parallel(a: Artwork, t: float):
    """Scene 2: 16:9 Master Edit branching gracefully into 3 vertical 9:16 Reels."""
    top = mix(82, 30, spring(t, 0.06, 0.78, damping=4.8))
    mw, mh = 576, 302
    mx0 = 465 - mw / 2
    a.radial_glow(465, top + mh * 0.5, 260, 130, ACCENT, alpha=34)
    a.glass_card((mx0, top, mx0 + mw, top + mh), radius=22, fill=DARK, outline=EDGE_BRIGHT)

    # Master header
    a.dot(mx0 + 26, top + 28, 4.2, ACCENT)
    a.text(mx0 + 40, top + 28, "MASTER CUT", 17, SOFT_TEXT)
    a.text(mx0 + mw - 24, top + 28, "16:9  ·  4K", 16, MUTED, "rm")

    # 16:9 Studio Cinema Frame
    vx, vy, vw, vh = mx0 + 20, top + 50, mw - 40, 206
    draw_cinema_viewport(a, vx, vy, vw, vh, (0.04, 0.04, 0.96, 0.96), t, radius=13)

    # Timecode tag inside bottom-right of viewport
    tc_sec = int(t * 2) % 60
    tc_frm = int((t * 30) % 30)
    a.rect((vx + vw - 118, vy + vh - 34, vx + vw - 12, vy + vh - 10), (14, 17, 21, 175), radius=6)
    a.text(vx + vw - 65, vy + vh - 22, f"00:04:{tc_sec:02d}:{tc_frm:02d}", 13, SOFT_TEXT, "mm")

    # Sleek scrubber track
    pos = smooth(t, 0.48, 4.2)
    sy = top + mh - 23
    a.line([(vx + 4, sy), (vx + vw - 4, sy)], "#272d36", 3.5)
    head_x = vx + 4 + (vw - 8) * pos
    a.line([(vx + 4, sy), (head_x, sy)], ACCENT, 3.5)
    a.radial_glow(head_x, sy, 14, 14, ACCENT_SOFT, alpha=95)
    a.flush_glows(blur_radius=5.0)
    a.dot(head_x, sy, 5.5, ACCENT_SOFT)
    a.dot(head_x, sy, 2.5, PAPER)

    # Smooth S-curve connectors + 3 vertical 9:16 Reel outputs
    crops = (
        (0.04, 0.02, 0.38, 0.98),
        (0.33, 0.02, 0.67, 0.98),
        (0.62, 0.02, 0.96, 0.98),
    )
    centers = (205, 465, 725)
    cw, ch = 166, 260
    start_pt = (465.0, top + mh + 2)

    for i, final_cx in enumerate(centers):
        p = spring(t, 0.68 + i * 0.14, 0.82, damping=4.6)
        if p <= 0.01:
            continue
        cx = mix(465, final_cx, clamp(p, 0.0, 1.18))
        cy = mix(545, 458, p)
        end_pt = (cx, cy - 4)
        c1 = (465.0, mix(start_pt[1], end_pt[1], 0.56))
        c2 = (cx, mix(start_pt[1], end_pt[1], 0.44))
        curve = [cubic_bezier(start_pt, c1, c2, end_pt, k / 24) for k in range(25)]

        bead = smooth(t, 1.02 + i * 0.16, 0.85)
        lit = bead > 0.85
        curve_col = blend_hex(EDGE_BRIGHT, ACCENT, clamp((bead - 0.15) * 1.4)) if bead > 0 else EDGE
        a.line(curve, curve_col, 2.0)

        if 0.02 < bead < 0.98:
            bx, by = cubic_bezier(start_pt, c1, c2, end_pt, bead)
            a.radial_glow(bx, by, 14, 14, ACCENT_SOFT, alpha=125)
            a.flush_glows(blur_radius=5.0)
            a.dot(bx, by, 4.2, ACCENT_SOFT)
            a.dot(bx, by, 2.0, PAPER)

        if lit:
            a.radial_glow(cx, cy + ch * 0.5, 95, 130, ACCENT, alpha=36)
        border = blend_hex(EDGE_BRIGHT, ACCENT, clamp((bead - 0.72) / 0.28)) if bead > 0.72 else EDGE_BRIGHT
        a.glass_card((cx - cw / 2, cy, cx + cw / 2, cy + ch), radius=19, fill=DARK, outline=border, width=1.6)

        # 9:16 cropped viewport
        ivx, ivy, ivw, ivh = cx - cw / 2 + 13, cy + 13, cw - 26, 198
        draw_cinema_viewport(a, ivx, ivy, ivw, ivh, crops[i], t + i * 0.7, radius=11)

        # Subtle animated audio level bars inside bottom of each Reel preview
        for b in range(4):
            bh = 4 + 8 * abs(math.sin(t * 3.2 + i * 1.3 + b * 0.9))
            bx0 = ivx + ivw - 30 + b * 5.5
            a.rect((bx0, ivy + ivh - 11 - bh, bx0 + 2.8, ivy + ivh - 11), ACCENT_SOFT, radius=1.4)

        # Card footer
        fy = cy + ch - 25
        a.dot(cx - 58, fy, 3.6, ACCENT if lit else QUIET)
        a.text(cx - 48, fy, f"REEL 0{i + 1}", 15, PAPER if lit else MUTED)
        a.text(cx + 60, fy, "9:16", 15, MUTED, "rm")


def specialists(a: Artwork, t: float):
    """Scene 3: Motion (easing curve), Sound (stereo spectrum), Color (smooth DaVinci wheel)."""
    titles = ("Motion", "Sound", "Color")
    tags = ("KEYFRAME", "MIX & LUFS", "GRADE")
    cw, ch = 274, 422

    for i, (title, tag) in enumerate(zip(titles, tags)):
        p = spring(t, i * 0.14 + 0.08, 0.78, damping=4.7)
        if p <= 0.01:
            continue
        x = 26 + i * 302
        top = mix(245, 134, p) + 2.8 * math.sin(t * 1.55 + i * 1.1) * clamp(p)
        bottom = top + ch

        a.radial_glow(x + cw / 2, top + ch * 0.42, 135, 165, ACCENT, alpha=26)
        a.glass_card((x, top, x + cw, bottom), radius=24, fill=DARK, outline=EDGE_BRIGHT)

        # Inner recessed studio screen
        ix0, iy0, ix1, iy1 = x + 18, top + 18, x + cw - 18, top + 288
        a.rect((ix0, iy0, ix1, iy1), DARK_INNER, "#232830", radius=16, width=1.1)

        if i == 0:
            # Subtle 4x4 grid inside Motion screen
            for g in range(1, 4):
                gx = mix(ix0 + 18, ix1 - 18, g / 4)
                gy = mix(iy0 + 22, iy1 - 22, g / 4)
                a.line([(gx, iy0 + 16), (gx, iy1 - 16)], "#1b2027", 1.0)
                a.line([(ix0 + 14, gy), (ix1 - 14, gy)], "#1b2027", 1.0)

            p0 = (ix0 + 24, iy1 - 36)
            p1 = (ix0 + 108, iy1 - 36)
            p2 = (ix1 - 108, iy0 + 36)
            p3 = (ix1 - 24, iy0 + 36)
            pts = [cubic_bezier(p0, p1, p2, p3, k / 64) for k in range(65)]

            # Soft translucent area fill under easing curve
            poly = pts + [(p3[0], iy1 - 36), (p0[0], iy1 - 36)]
            a.polygon(poly, hex_rgba(ACCENT, 34))

            # Tangent handles
            a.line([p0, p1], "#444d59", 1.4)
            a.line([p3, p2], "#444d59", 1.4)
            a.dot(p1[0], p1[1], 3.8, DARK_INNER, MUTED, 1.4)
            a.dot(p2[0], p2[1], 3.8, DARK_INNER, MUTED, 1.4)

            # Smooth easing curve
            a.line(pts, ACCENT, 3.0)
            a.dot(p0[0], p0[1], 5.0, DARK_INNER, PAPER, 1.8)
            a.dot(p3[0], p3[1], 5.0, DARK_INNER, PAPER, 1.8)

            # Gliding playhead along the curve
            u = clamp(smooth(t, 0.55, 2.0) + 0.08 * math.sin((t - 2.5) * 1.4) * smooth(t, 2.5, 0.7))
            hx, hy = cubic_bezier(p0, p1, p2, p3, u)
            a.radial_glow(hx, hy, 18, 18, ACCENT_SOFT, alpha=110)
            a.flush_glows(blur_radius=5.5)
            a.dot(hx, hy, 7.5, ACCENT)
            a.dot(hx, hy, 3.2, PAPER)

        elif i == 1:
            # High-density sleek stereo spectrum
            a.text(ix1 - 14, iy0 + 20, "-14 LUFS", 13, QUIET, "rm")
            mid_y = (iy0 + iy1) / 2 + 4
            a.line([(ix0 + 18, mid_y), (ix1 - 18, mid_y)], "#21272f", 1.0)
            count = 27
            active_limit = int(count * smooth(t, 0.75, 2.4))
            bar_span = ix1 - ix0 - 36
            step = bar_span / (count - 1)
            for n in range(count):
                env = 0.18 + 0.82 * math.sin((n + 1) / (count + 1) * math.pi) ** 1.15
                wave = 0.42 + 0.58 * abs(math.sin(n * 0.52 + t * 2.6) * math.cos(n * 0.23 - t * 1.4))
                amp = (14 + 142 * wave) * env
                bx = ix0 + 18 + n * step
                is_active = n <= active_limit
                col = blend_hex(ACCENT_DEEP, ACCENT_SOFT, env * 0.85) if is_active else "#303640"
                a.rect((bx - 1.8, mid_y - amp / 2, bx + 1.8, mid_y + amp / 2), col, radius=1.8)
                if is_active and env > 0.72:
                    a.radial_glow(bx, mid_y, 8, amp * 0.35, ACCENT, alpha=16)
            a.flush_glows(blur_radius=6.0)

        else:
            # Smooth DaVinci-style Color Wheel
            cx, cy = (ix0 + ix1) / 2, (iy0 + iy1) / 2
            wheel = color_grading_wheel()
            r_wheel = 92
            a.paste_rgba(wheel, (cx - r_wheel, cy - r_wheel, cx + r_wheel, cy + r_wheel))

            # Frosted inner calibration dial & hairline crosshairs
            a.dot(cx, cy, 46, "#181c22", "#313842", 1.3)
            a.line([(cx - 34, cy), (cx + 34, cy)], "#282e37", 1.0)
            a.line([(cx, cy - 34), (cx, cy + 34)], "#282e37", 1.0)
            a.dot(cx, cy, 20, None, "#2a3039", 1.0)

            # Smooth orbiting grading balance target
            ang = t * 0.95 - 0.6
            tx = cx + 22 * math.cos(ang)
            ty = cy + 22 * math.sin(ang)
            a.line([(cx, cy), (tx, ty)], ACCENT_DEEP, 1.5)
            a.radial_glow(tx, ty, 14, 14, ACCENT_SOFT, alpha=95)
            a.flush_glows(blur_radius=5.0)
            a.dot(tx, ty, 6.2, ACCENT, PAPER, 1.5)

            # Subtle Lift / Gamma / Gain micro-dots at bottom of screen
            for k, lbl in enumerate(("L", "G", "G")):
                lx = cx - 42 + k * 42
                ly = iy1 - 20
                a.dot(lx - 10, ly, 3.2, (SAND, ACCENT, ACCENT_SOFT)[k])
                a.text(lx + 4, ly, lbl, 12, QUIET)

        # Card footer: Title & Role Tag
        a.line([(x + 22, bottom - 106), (x + cw - 22, bottom - 106)], "#242a33", 1.2)
        a.text(x + 24, bottom - 73, tag, 14, ACCENT)
        a.text(x + 24, bottom - 40, title, 31, PAPER)

    # Expanding bottom studio rule
    rule_w = 720 * smooth(t, 0.95, 1.25)
    if rule_w > 4:
        a.line([(465 - rule_w / 2, 608), (465 + rule_w / 2, 608)], EDGE_BRIGHT, 1.5)
        a.radial_glow(465, 608, 18, 12, ACCENT, alpha=75)
        a.flush_glows(blur_radius=5.0)
        a.dot(465, 608, 4.5, ACCENT_SOFT)


def quality_review(a: Artwork, t: float):
    """Scene 4: Sleek NLE Timeline + QC Milestone Stepper."""
    top = mix(84, 34, spring(t, 0.05, 0.75, damping=4.8))
    x0, x1, bh = 54, 876, 384
    a.radial_glow(465, top + bh * 0.45, 310, 150, ACCENT, alpha=26)
    a.glass_card((x0, top, x1, top + bh), radius=24, fill=DARK, outline=EDGE_BRIGHT)

    # Header bar
    a.text(x0 + 32, top + 38, "PROJECT TIMELINE", 19, SOFT_TEXT)
    qc_done = smooth(t, 4.4, 0.55)
    pill_fill = blend_hex("#20262e", ACCENT_SURFACE, qc_done)
    pill_edge = blend_hex(EDGE_BRIGHT, ACCENT, qc_done)
    pill_text = blend_hex(MUTED, ACCENT_SOFT, qc_done)
    a.rect((x1 - 186, top + 21, x1 - 30, top + 55), pill_fill, pill_edge, radius=17, width=1.2)
    a.dot(x1 - 166, top + 38, 4.0, ACCENT_SOFT if qc_done > 0.5 else SAND)
    a.text(x1 - 152, top + 38, "QC PASSED" if qc_done > 0.5 else "QC REVIEW", 14, pill_text)

    # 3 Tracks (V1, A1, FX)
    labels = ("V1", "A1", "FX")
    lx0, lx1 = x0 + 78, x1 - 32
    for row, lbl in enumerate(labels):
        ry = top + 82 + row * 72
        a.text(x0 + 34, ry + 28, lbl, 16, QUIET)
        a.rect((lx0, ry, lx1, ry + 56), DARK_INNER, "#1f242c", radius=11, width=1.0)

    clips = (
        (lx0 + 14, lx0 + 206, 0, "#313b47", "#485666"),
        (lx0 + 220, lx0 + 462, 0, "#37424f", "#4f5e70"),
        (lx0 + 476, lx1 - 14, 0, "#303a45", "#465464"),
        (lx0 + 54, lx0 + 318, 1, "#2c4c46", "#4b7b72"),
        (lx0 + 334, lx0 + 548, 1, "#335851", "#578c82"),
        (lx0 + 564, lx1 - 18, 1, "#2a4742", "#47736b"),
        (lx0 + 18, lx0 + 278, 2, "#3a3840", "#55525c"),
        (lx0 + 294, lx0 + 506, 2, "#423f48", "#5f5b66"),
        (lx0 + 522, lx1 - 14, 2, "#38363e", "#524f59"),
    )

    playhead = mix(lx0 + 18, lx1 - 18, smooth(t, 0.55, 5.2))

    for i, (cl, cr, row, fill, rim) in enumerate(clips):
        w = (cr - cl) * arrive(t, 0.08 + i * 0.07, 0.52)
        if w <= 10:
            continue
        cy = top + 92 + row * 72
        passed = cl + w * 0.4 <= playhead
        c_fill = blend_hex(fill, ACCENT_DEEP if row == 1 else "#434f5e", 0.28) if passed else fill
        a.rect((cl, cy, cl + w, cy + 36), c_fill, rim, radius=7, width=1.0)

        # Delicate internal studio details per track
        if row == 1 and w > 30:
            # Tiny audio waveform ticks inside A1 clips
            n_ticks = int((w - 16) / 7)
            for k in range(n_ticks):
                tx = cl + 8 + k * 7
                th = 4 + 9 * abs(math.sin(k * 0.75 + i))
                a.line([(tx, cy + 18 - th / 2), (tx, cy + 18 + th / 2)], (167, 207, 199, 105), 1.6)
        elif row == 2 and w > 40:
            a.dot(cl + 16, cy + 18, 2.8, SAND)
            if w > 90:
                a.dot(cl + w - 16, cy + 18, 2.8, ACCENT_SOFT)

    # Luminous Playhead Beam
    a.radial_glow(playhead, top + 190, 18, 120, ACCENT, alpha=48)
    a.flush_glows(blur_radius=7.0)
    a.line([(playhead, top + 74), (playhead, top + 298)], ACCENT_SOFT, 2.2)
    a.dot(playhead, top + 74, 6.0, ACCENT_SOFT, PAPER, 1.2)

    # Bottom ruler
    ry = top + 334
    a.line([(lx0, ry), (lx1, ry)], EDGE, 1.3)
    for idx, tx in enumerate(range(int(lx0), int(lx1) + 1, 28)):
        tall = 6 if idx % 4 == 0 else 3.5
        a.line([(tx, ry - tall), (tx, ry + tall)], "#586270" if idx % 4 == 0 else "#343b45", 1.1)

    # Bottom Milestone Stepper: Deadline -> Review -> Approved
    rail_y = 546
    rail_x0, rail_x1 = 186, 744
    rail_prog = smooth(t, 0.95, 3.0)
    a.line([(rail_x0, rail_y), (rail_x1, rail_y)], EDGE, 2.4)
    if rail_prog > 0:
        a.line([(rail_x0, rail_y), (mix(rail_x0, rail_x1, rail_prog), rail_y)], ACCENT, 2.4)

    for i, item in enumerate(("Deadline", "Review", "Approved")):
        nx = rail_x0 + 279 * i
        comp = spring(t, 0.95 + i * 1.10, 0.62, damping=4.2)
        if comp > 0.15:
            a.radial_glow(nx, rail_y, 44, 44, ACCENT, alpha=int(65 * clamp(comp)))
        a.flush_glows(blur_radius=7.0)
        a.dot(nx, rail_y, 30, DARK, EDGE_BRIGHT, 1.8)
        if comp > 0:
            a.dot(nx, rail_y, 29 * comp, ACCENT_DEEP, ACCENT_SOFT if comp > 0.7 else None, 1.6)
            if comp > 0.45:
                check_mark(a, nx, rail_y, 22, PAPER, scale=clamp((comp - 0.45) / 0.55, 0.0, 1.15))
        a.text(nx, 616, item, 26, PAPER if comp > 0.4 else MUTED, "mm")


def quote_comparison(a: Artwork, t: float):
    """Scene 5: Clean side-by-side scope & quote comparison."""
    # Top scope badge + connector brackets
    a.rect((376, 30, 554, 68), PANEL, EDGE_BRIGHT, radius=19, width=1.2)
    a.text(465, 49, "SAME SCOPE", 16, SOFT_TEXT, "mm")
    a.line([(230, 92), (700, 92)], EDGE, 1.6)
    a.line([(465, 68), (465, 92)], EDGE, 1.6)
    a.line([(230, 92), (230, 118)], EDGE, 1.6)
    a.line([(700, 92), (700, 118)], EDGE, 1.6)

    cw, ch = 380, 492
    emphasis = spring(t, 2.55, 0.85, damping=4.6)

    for i, name in enumerate(("Fiverr quote", "Edicut quote")):
        p = spring(t, 0.08 + 0.14 * i, 0.78, damping=4.8)
        if p <= 0.01:
            continue
        cx = mix(465, 230 + i * 470, p)
        left = cx - cw / 2
        right = cx + cw / 2
        top = 152 - (22 * emphasis if i == 1 else 0.0)

        is_edicut = i == 1
        if is_edicut and emphasis > 0.05:
            a.radial_glow(cx, top + ch * 0.5, 210, 265, ACCENT, alpha=int(55 * emphasis))

        border = blend_hex(EDGE_BRIGHT, ACCENT, emphasis) if is_edicut else EDGE
        b_width = 2.0 if (is_edicut and emphasis > 0.4) else 1.4
        a.glass_card((left, top, right, top + ch), radius=24, fill=DARK, outline=border, width=b_width)

        # Top role pill
        if is_edicut:
            tag_fill = blend_hex(PANEL, ACCENT_SURFACE, emphasis)
            tag_edge = blend_hex(EDGE_BRIGHT, ACCENT, emphasis)
            tag_txt = blend_hex(MUTED, ACCENT_SOFT, emphasis)
            a.rect((left + 26, top + 26, left + 178, top + 58), tag_fill, tag_edge, radius=16, width=1.1)
            a.dot(left + 44, top + 42, 3.6, ACCENT_SOFT if emphasis > 0.4 else QUIET)
            a.text(left + 56, top + 42, "STUDIO TEAM", 13, tag_txt)
        else:
            a.rect((left + 26, top + 26, left + 152, top + 58), PANEL, EDGE, radius=16, width=1.1)
            a.text(left + 89, top + 42, "FREELANCE", 13, QUIET, "mm")

        # Title
        title_col = PAPER if is_edicut else SOFT_TEXT
        a.text(left + 26, top + 106, name, 35, title_col)
        a.line([(left + 26, top + 148), (right - 26, top + 148)], "#252b34", 1.5)

        # Scope checklist rows
        for row, item in enumerate(("Video edits", "Revisions", "Delivery formats")):
            y = top + 200 + row * 78
            comp = spring(t, 0.78 + row * 0.40 + i * 0.10, 0.48, damping=4.3)
            if is_edicut:
                dot_fill = ACCENT_DEEP if comp > 0.4 else PANEL
                dot_edge = ACCENT_SOFT if comp > 0.5 else EDGE_BRIGHT
                chk_col = PAPER
            else:
                dot_fill = "#2d333c" if comp > 0.4 else PANEL
                dot_edge = "#464e5b" if comp > 0.5 else EDGE
                chk_col = SOFT_TEXT

            a.dot(left + 44, y, 13 * mix(0.85, 1.0, comp), dot_fill, dot_edge, 1.3)
            if comp > 0.45:
                check_mark(a, left + 44, y, 11.5, chk_col, scale=clamp((comp - 0.45) / 0.55, 0.0, 1.15))

            row_col = (PAPER if is_edicut else SOFT_TEXT) if comp > 0.4 else MUTED
            a.text(left + 72, y, item, 24, row_col)
            a.line([(left + 26, y + 36), (right - 26, y + 36)], "#21262e", 1.1)

        # Bottom summary footer
        fy = top + ch - 46
        if is_edicut:
            e_clamped = clamp(emphasis)
            footer_col = blend_hex(MUTED, ACCENT_SOFT, e_clamped)
            a.text(left + 26, fy - 10, "Lower cost · Full studio team", 16, footer_col)
            a.line([(left + 26, fy + 16), (right - 26, fy + 16)], EDGE, 3.0)
            if e_clamped > 0:
                a.line([(left + 26, fy + 16), (mix(left + 26, right - 26, e_clamped), fy + 16)], ACCENT, 3.0)
        else:
            a.text(left + 26, fy - 10, "Single editor · Standard quote", 16, QUIET)
            a.line([(left + 26, fy + 16), (right - 26, fy + 16)], "#252b33", 2.5)


ARTWORK_SCENES = {2: parallel, 3: specialists, 4: quality_review, 5: quote_comparison}


def artwork_frame(index: int, seconds: float, font: Path, base: Image.Image) -> Image.Image:
    artwork = Artwork(font)
    ARTWORK_SCENES[index](artwork, seconds)
    image = base.copy()
    image.alpha_composite(artwork.finish(), ART_POSITION)
    return image


def render_artwork(index: int, frames: int, fps: int, overlap: int,
                   card: Path, font: Path, output: Path) -> None:
    size = f"{FRAME_SIZE[0]}x{FRAME_SIZE[1]}"
    cmd = [
        "ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", size, "-r", str(fps), "-i", "pipe:0",
        "-an", "-frames:v", str(frames), "-c:v", "libx264", "-preset", "veryfast",
        "-crf", "15", "-threads", "4", "-pix_fmt", "yuv420p", str(output),
    ]
    base = artwork_background()
    with Image.open(card) as source:
        overlay = source.convert("RGBA")
    opacity = overlay.getchannel("A")
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        assert proc.stdin is not None
        try:
            enter_start = overlap / fps - 0.08
            for f in range(frames):
                t = f / fps
                frame = artwork_frame(index, t, font, base)
                fade_in = smooth(t, enter_start, 0.14)
                fade_out = 1 - smooth(t, (frames - overlap) / fps - 0.10, 0.13)
                amount = min(fade_in, fade_out)
                if amount > 0:
                    overlay.putalpha(opacity if amount == 1 else opacity.point(
                        [int(value * amount) for value in range(256)]
                    ))
                    dy = round((1.0 - spring(t, enter_start, 0.52, damping=5.4)) * 38)
                    frame.alpha_composite(overlay, dest=(0, max(0, dy)), source=(0, max(0, -dy)))
                proc.stdin.write(frame.convert("RGB").tobytes())
        finally:
            proc.stdin.close()
        result = proc.wait()
        if result != 0:
            raise subprocess.CalledProcessError(result, cmd)
