"""Kneadly product film compositor.

Reads <work>/meta.json + frames/ (from capture.mjs) and renders the picture track:
cobalt background, rounded app window with shadow, eased virtual camera, vector cursor,
click pulses, role badge, narration captions and cross-dissolves at cuts. Streams raw
frames into ffmpeg (H.264, 60 fps, bt709).

    python compositor.py <work> <narration.json> <ffmpeg.exe>
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

WORK = Path(sys.argv[1])
NARR = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
FFMPEG = sys.argv[3]
META = json.loads((WORK / "meta.json").read_text(encoding="utf-8"))
VO = json.loads((WORK / "vo" / "durations.json").read_text(encoding="utf-8"))["durations"]
FPS = META["fps"]
VW, VH = META["viewport"]
DSF = META["dsf"]
OW, OH = 1920, 1080
PANEL_W = 1664
S1 = PANEL_W / VW  # screen px per css px at zoom 1
P0 = ((OW - PANEL_W) / 2, (OH - VH * S1) / 2)
TWEEN = 66  # frames per camera move (1.1 s), ease-in-out
PAD = 6  # transparent edge-coloured border around each source frame (exact window edges)
XFADE = 14
FONT_DIR = Path("C:/Windows/Fonts")

frames = META["frames"]
cut_frames = sorted(e["frame"] for e in META["events"] if e["type"] == "cut")
cut_set = set(cut_frames)

clicks = [e for e in META["events"] if e["type"] == "click"]
OUTRO_START = next((e["frame"] for e in META["events"] if e["type"] == "outro"), len(frames))
vo_marks = [e for e in META["events"] if e["type"] == "vo"]
lines = {l["id"]: l["text"] for l in NARR["lines"]}


def display_text(t: str) -> str:
    return t.replace("Needly", "Kneadly").replace("I G S T", "IGST").replace("G S T", "GST")


captions = []  # (start, end, text)
for m in vo_marks:
    start = m["frame"] + int(0.25 * FPS)
    end = start + int(VO[m["id"]] * FPS) + 6
    captions.append((start, end, display_text(lines[m["id"]])))


def window_rect(cam):
    z, fx, fy = cam
    s = S1 * z
    p1 = (P0[0] + fx * S1, P0[1] + fy * S1)
    t = min(1.0, max(0.0, (z - 1) / 0.45))
    sx = p1[0] + (OW / 2 - p1[0]) * t
    sy = p1[1] + (OH / 2 - p1[1]) * t
    ox, oy = sx - fx * s, sy - fy * s
    w, h = VW * s, VH * s
    if w >= OW:
        ox = min(0, max(OW - w, ox))
    else:
        ox = min(OW - w, max(0, ox))
    if h >= OH:
        oy = min(0, max(OH - h, oy))
    else:
        oy = min(OH - h, max(0, oy))
    return ox, oy, s


def clamp_rect(ox, oy, sc):
    w, h = VW * sc, VH * sc
    ox = min(0, max(OW - w, ox)) if w >= OW else min(OW - w, max(0, ox))
    oy = min(0, max(OH - h, oy)) if h >= OH else min(OH - h, max(0, oy))
    return ox, oy, sc


def ease(t: float) -> float:
    return 4 * t * t * t if t < 0.5 else 1 - (-2 * t + 2) ** 3 / 2


# ───────────── camera: one eased move per framing change (no chasing) ─────────────
# Interpolates the page point under the frame centre linearly and the scale geometrically,
# so a push-in reads as one smooth camera move; every frame is clamped continuously.
rects = []
cur = tw = last = None
for i, f in enumerate(frames):
    if f.get("full"):
        rects.append(None)
        cur = tw = last = None
        continue
    tgt = tuple(f["cam"])
    if cur is None or i in cut_set:
        cur, tw, last = window_rect(tgt), None, tgt
    elif tgt != last:
        nxt = window_rect(tgt)
        # longer moves take longer: ~0.9 s for a nudge, up to 1.6 s for a big pan or push-in
        dist = math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]) + abs(math.log(nxt[2] / cur[2])) * 900
        dur = int(min(96, max(54, 54 + dist * 0.045)))
        tw, last = (i, cur, nxt, dur), tgt
    if tw:
        e = (i - tw[0] + 1) / tw[3]
        a, b = tw[1], tw[2]
        if e >= 1:
            cur, tw = b, None
        else:
            e = ease(e)
            sc = a[2] * (b[2] / a[2]) ** e
            ca = ((OW / 2 - a[0]) / a[2], (OH / 2 - a[1]) / a[2])
            cb = ((OW / 2 - b[0]) / b[2], (OH / 2 - b[1]) / b[2])
            cx, cy = ca[0] + (cb[0] - ca[0]) * e, ca[1] + (cb[1] - ca[1]) * e
            cur = clamp_rect(OW / 2 - cx * sc, OH / 2 - cy * sc, sc)
    rects.append(cur)



# ───────────── assets (built once per worker) ─────────────
def background() -> Image.Image:
    yy, xx = np.mgrid[0:OH, 0:OW].astype(np.float32)
    d = np.sqrt(((xx - OW * 0.2) / (OW * 1.2)) ** 2 + ((yy - OH * 0.1) / (OH * 0.9)) ** 2)
    stops = [(0.0, (47, 91, 181)), (0.38, (31, 71, 153)), (1.0, (14, 34, 73))]
    img = np.zeros((OH, OW, 3), np.float32)
    for c in range(3):
        img[..., c] = np.interp(d, [s[0] for s in stops], [s[1][c] for s in stops])
    return Image.fromarray(img.clip(0, 255).astype(np.uint8))


BG = None
FONT_PILL = FONT_CAP = None


def init_worker():
    global BG, FONT_PILL, FONT_CAP
    BG = background()
    FONT_PILL = ImageFont.truetype(str(FONT_DIR / "seguisb.ttf"), 22)
    FONT_CAP = ImageFont.truetype(str(FONT_DIR / "seguisb.ttf"), 34)


@lru_cache(maxsize=6)
def load(img_idx: int) -> Image.Image:
    info = META["images"][img_idx]
    im = Image.open(WORK / "frames" / info["file"])
    im.load()
    return im.convert("RGB")


@lru_cache(maxsize=4)
def load_window(img_idx: int) -> Image.Image:
    """Source frame as RGBA with rounded corners and a transparent, edge-coloured border, so a
    single float-precise resample gives exact, antialiased window edges at any camera position."""
    src = np.asarray(load(img_idx))
    rgb = np.pad(src, ((PAD, PAD), (PAD, PAD), (0, 0)), mode="edge")
    h, w = src.shape[:2]
    m = Image.new("L", (w * 2, h * 2), 0)
    rad = int(18 / S1 * DSF * 2)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), radius=rad, fill=255)
    alpha = np.zeros((h + 2 * PAD, w + 2 * PAD), np.uint8)
    alpha[PAD:PAD + h, PAD:PAD + w] = np.asarray(m.resize((w, h), Image.LANCZOS))
    return Image.fromarray(np.dstack([rgb, alpha]), "RGBA")


@lru_cache(maxsize=64)
def shadow(w: int, h: int, r: int) -> Image.Image:
    pad = 60
    m = Image.new("L", (w + pad * 2, h + pad * 2), 0)
    ImageDraw.Draw(m).rounded_rectangle((pad, pad + 18, pad + w, pad + h + 18), radius=r, fill=120)
    return m.filter(ImageFilter.GaussianBlur(28))


@lru_cache(maxsize=16)
def cursor_sprite(size: int) -> Image.Image:
    k = 4
    pts = [(4, 2), (19, 13), (12.5, 14.2), (16, 21), (13, 22.4), (9.6, 15.6), (4, 20)]
    sc = size / 24 * k
    im = Image.new("RGBA", (size * k, size * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    poly = [(x * sc, y * sc) for x, y in pts]
    d.polygon(poly, fill=(18, 26, 46, 255), outline=(255, 255, 255, 255), width=int(1.8 * sc))
    sh = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).polygon([(x + 1.5 * sc, y + 2 * sc) for x, y in poly], fill=(0, 0, 0, 90))
    sh = sh.filter(ImageFilter.GaussianBlur(1.5 * sc))
    out = Image.alpha_composite(sh, im)
    return out.resize((size, size), Image.LANCZOS)


def draw_app(i: int) -> Image.Image:
    f = frames[i]
    ox, oy, s = rects[i]
    w, h = VW * s, VH * s
    canvas = BG.copy()
    if w < OW + 2 or h < OH + 2:
        sh = shadow(int(w), int(h), 22)
        canvas.paste((8, 18, 42), (int(round(ox)) - 60, int(round(oy)) - 60), sh)
    # visible region in whole output pixels; the source box is computed from those exact pixel
    # positions in float, so content never snaps to the pixel grid while the camera moves
    x0, y0 = max(0, math.floor(ox)), max(0, math.floor(oy))
    x1, y1 = min(OW, math.ceil(ox + w)), min(OH, math.ceil(oy + h))
    k = DSF / s
    box = ((x0 - ox) * k + PAD, (y0 - oy) * k + PAD, (x1 - ox) * k + PAD, (y1 - oy) * k + PAD)
    win = load_window(f["img"])
    part = win.resize((x1 - x0, y1 - y0), Image.BICUBIC, box=box)
    canvas = canvas.convert("RGBA")
    canvas.alpha_composite(part, (x0, y0))
    # click pulses
    ov = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for c in clicks:
        age = i - c["frame"]
        if 0 <= age < 22:
            t = age / 22
            rad = (12 + 30 * (1 - (1 - t) ** 3)) * min(1.6, s / S1)
            cx, cy = ox + c["x"] * s, oy + c["y"] * s
            a = int(230 * (1 - t))
            od.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), outline=(255, 206, 74, a), width=max(3, int(4 * s / S1)))
    canvas = Image.alpha_composite(canvas, ov)
    # cursor
    size = int(30 * (1 + (s / S1 - 1) * 0.55))
    cur = cursor_sprite(size)
    mx, my = ox + f["mx"] * s, oy + f["my"] * s
    canvas.alpha_composite(cur, (int(mx - size * 4 / 24), int(my - size * 2 / 24)))
    # role badge
    # role badge: visible on wide shots, fades away as the camera pushes in (it would cover the app)
    fade = max(0.0, min(1.0, (1.08 - s / S1) / 0.06))
    if f.get("role") and fade > 0:
        layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        draw_pill(layer, f["role"])
        if fade < 1:
            layer.putalpha(layer.getchannel("A").point(lambda v: int(v * fade)))
        canvas.alpha_composite(layer)
    return canvas


def draw_pill(canvas: Image.Image, text: str):
    d = ImageDraw.Draw(canvas)
    tw = d.textlength(text, font=FONT_PILL)
    x, y, hgt = 28, 18, 40
    w = int(tw + 52)
    pill = Image.new("RGBA", (w * 2, hgt * 2), (0, 0, 0, 0))
    ImageDraw.Draw(pill).rounded_rectangle((0, 0, w * 2 - 1, hgt * 2 - 1), radius=hgt, fill=(14, 34, 73, 225))
    pill = pill.resize((w, hgt), Image.LANCZOS)
    canvas.alpha_composite(pill, (x, y))
    dot = (255, 206, 74, 255) if "client" in text else (120, 200, 160, 255)
    d.ellipse((x + 17, y + 15, x + 27, y + 25), fill=dot)
    d.text((x + 36, y + 7), text, font=FONT_PILL, fill=(255, 255, 255, 255))


def wrap(d: ImageDraw.ImageDraw, text: str, font, maxw: int) -> list[str]:
    words, rows, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if d.textlength(trial, font=font) <= maxw:
            cur = trial
        else:
            rows.append(cur)
            cur = w
    if cur:
        rows.append(cur)
    return rows


def draw_caption(canvas: Image.Image, i: int):
    for start, end, text in captions:
        if start <= i < end:
            fade = min(1.0, (i - start) / 8, (end - i) / 8)
            d = ImageDraw.Draw(canvas)
            rows = wrap(d, text, FONT_CAP, 1300)
            lh = 46
            bw = int(max(d.textlength(r, font=FONT_CAP) for r in rows) + 64)
            bh = lh * len(rows) + 30
            bx, by = (OW - bw) // 2, OH - bh - 44
            box = Image.new("RGBA", (bw * 2, bh * 2), (0, 0, 0, 0))
            ImageDraw.Draw(box).rounded_rectangle((0, 0, bw * 2 - 1, bh * 2 - 1), radius=28, fill=(10, 22, 52, int(200 * fade)))
            canvas.alpha_composite(box.resize((bw, bh), Image.LANCZOS), (bx, by))
            for k, row in enumerate(rows):
                tw = d.textlength(row, font=FONT_CAP)
                d.text(((OW - tw) / 2, by + 14 + k * lh), row, font=FONT_CAP, fill=(255, 255, 255, int(255 * fade)))
            return


def render_raw(i: int) -> Image.Image:
    f = frames[i]
    if f.get("full"):
        im = load(f["img"])
        return (im if im.size == (OW, OH) else im.resize((OW, OH), Image.LANCZOS)).convert("RGBA")
    return draw_app(i)


def render(i: int) -> bytes:
    img = render_raw(i)
    # cross-dissolve after a cut, from the last frame before it
    for c in cut_frames:
        if c <= i < c + XFADE and c > 0:
            prev = render_raw(c - 1)
            t = (i - c + 1) / (XFADE + 1)
            t = t * t * (3 - 2 * t)
            img = Image.blend(prev, img, t)
            break
    if i < OUTRO_START:
        draw_caption(img, i)
    return img.convert("RGB").tobytes()


def main():
    out = WORK / "picture.mp4"
    cmd = [
        FFMPEG, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OW}x{OH}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
        "-movflags", "+faststart", str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    n = len(frames)
    with Pool(processes=10, initializer=init_worker) as pool:
        for k, buf in enumerate(pool.imap(render, range(n), chunksize=24)):
            proc.stdin.write(buf)
            if k % 600 == 0:
                print(f"  frame {k}/{n}", flush=True)
    proc.stdin.close()
    proc.wait()
    print("picture:", out, f"{n} frames, {n / FPS:.1f} s")


if __name__ == "__main__":
    main()
