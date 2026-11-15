"""Kneadly product film sound: original score + synthesized SFX + voice-over, ducked and mixed.

    python mix.py <work>          -> <work>/mix.wav (48 kHz stereo)

Everything is generated here (no samples, no licences): the score follows the film's structure
(intro / groove / outro) at 96 BPM in D major; SFX are placed on the frames the capture logged.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

WORK = Path(sys.argv[1])
META = json.loads((WORK / "meta.json").read_text(encoding="utf-8"))
FPS = META["fps"]
SR = 48000
DUR = len(META["frames"]) / FPS + 1.5
N = int(DUR * SR)
rng = np.random.default_rng(7)
ev = META["events"]
t_of = lambda frame: frame / FPS  # noqa: E731
intro_end = next(e["frame"] for e in ev if e["type"] == "cut") / FPS
outro_start = next(e["frame"] for e in ev if e["type"] == "outro") / FPS


def tt(sec: float) -> np.ndarray:
    return np.arange(int(sec * SR)) / SR


def add(buf: np.ndarray, sig: np.ndarray, at: float, gain: float = 1.0):
    i = int(at * SR)
    if i >= len(buf) or i + len(sig) <= 0:
        return
    if i < 0:
        sig, i = sig[-i:], 0
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def lp(x, hz, order=2):
    return sosfilt(butter(order, hz, "low", fs=SR, output="sos"), x)


def hp(x, hz, order=2):
    return sosfilt(butter(order, hz, "high", fs=SR, output="sos"), x)


def bp(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)


def note(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


# ───────────── instruments ─────────────
def pad(freqs, sec):
    t = tt(sec)
    s = np.zeros_like(t)
    for f in freqs:
        for det in (-0.12, 0.0, 0.11):
            ff = f * 2 ** (det / 12)
            s += np.sin(2 * np.pi * ff * t) + 0.35 * np.sin(2 * np.pi * 2 * ff * t) + 0.12 * np.sin(2 * np.pi * 3 * ff * t)
    env = np.minimum(1, t / 0.9) * np.minimum(1, (sec - t) / 0.9)
    return lp(s * env / (len(freqs) * 3), 1800)


def pluck(f, sec=0.9, bright=1.0):
    t = tt(sec)
    s = np.sin(2 * np.pi * f * t) + 0.45 * bright * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 9) + 0.2 * bright * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 14)
    return s * np.exp(-t * 5.5) * np.minimum(1, t / 0.004)


def bell(f, sec=2.2):
    t = tt(sec)
    s = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t * 3) + 0.25 * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-t * 6)
    return s * np.exp(-t * 2.2) * np.minimum(1, t / 0.003)


def bass(f, sec):
    t = tt(sec)
    s = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    env = np.minimum(1, t / 0.01) * np.exp(-t * 1.6) * np.minimum(1, (sec - t) / 0.05)
    return lp(s * env, 900)


def kick():
    t = tt(0.4)
    f = 45 + 85 * np.exp(-t * 32)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9) + 0.15 * hp(rng.standard_normal(len(t)), 2000) * np.exp(-t * 120)


def clap():
    t = tt(0.25)
    n = rng.standard_normal(len(t))
    env = np.exp(-t * 22) + 0.5 * np.exp(-((t - 0.012) % 0.011) * 300) * (t < 0.035)
    return bp(n, 900, 5000) * env * 0.7


def shaker():
    t = tt(0.07)
    return hp(rng.standard_normal(len(t)), 6000) * np.exp(-t * 60) * np.minimum(1, t / 0.008)


# ───────────── score ─────────────
BPM = 96
BEAT = 60 / BPM
BAR = BEAT * 4
chords = [  # D, Bm, G, A (with colour tones)
    [62, 66, 69, 73],
    [59, 62, 66, 69],
    [55, 59, 62, 66],
    [57, 61, 64, 69],
]
roots = [38, 35, 31, 33]
music = np.zeros(N)
drums = np.zeros(N)

# intro: pad + bell arpeggio rising into the logo
for b in range(int(intro_end / BAR) + 1):
    ch = chords[b % 4]
    add(music, pad([note(m) for m in ch], BAR + 0.9), b * BAR, 0.55)
    for k, m in enumerate([ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12]):
        add(music, bell(note(m), 1.6), b * BAR + k * BEAT, 0.10)

# groove: from the first app frame to the outro
g0 = intro_end
bars = int((outro_start - g0) / BAR) + 1
for b in range(bars):
    at = g0 + b * BAR
    ch = chords[b % 4]
    add(music, pad([note(m) for m in ch], BAR + 0.6), at, 0.38)
    for beat in range(4):
        add(music, bass(note(roots[b % 4]), BEAT * 0.95), at + beat * BEAT, 0.42 if beat % 2 == 0 else 0.30)
        add(drums, kick(), at + beat * BEAT, 0.55 if beat % 2 == 0 else 0.0)
        if beat % 2 == 1:
            add(drums, clap(), at + beat * BEAT, 0.28)
    for e in range(8):
        add(drums, shaker(), at + e * BEAT / 2 + (0.012 if e % 2 else 0), 0.10 if e % 2 else 0.06)
        # arpeggiated plucks, an octave up, gentle
        m = ch[[0, 2, 1, 3, 2, 0, 3, 1][e]] + 12
        add(music, pluck(note(m), 0.7, 0.8), at + e * BEAT / 2, 0.14 if b >= 1 else 0.07)

# outro: resolve on D with a held pad and bells
add(music, pad([note(m) for m in [50, 62, 66, 69, 74]], DUR - outro_start + 1), outro_start, 0.6)
for k, m in enumerate([74, 78, 81, 86]):
    add(music, bell(note(m), 3.0), outro_start + 0.3 + k * 0.22, 0.13)

# reverb on the music bus
ir_t = tt(2.0)
ir = rng.standard_normal(len(ir_t)) * np.exp(-ir_t * 3.2)
ir = lp(ir, 5000)
ir /= np.sqrt(np.sum(ir ** 2))
music = music + 0.22 * fftconvolve(music, ir)[:N]
music_bus = music + drums

# ───────────── voice-over ─────────────
vo = np.zeros(N)
vo_env = np.zeros(N)
for e in ev:
    if e["type"] != "vo":
        continue
    clip, sr = sf.read(WORK / "vo" / f"{e['id']}.wav", dtype="float32")
    if clip.ndim > 1:
        clip = clip.mean(axis=1)
    if sr != SR:
        clip = resample_poly(clip, SR, sr)
    start = t_of(e["frame"]) + 0.25
    add(vo, clip, start, 1.0)
    add(vo_env, np.ones(len(clip)), start, 1.0)
# smooth the ducking envelope (fast attack, slower release)
k = int(0.25 * SR)
duck = np.convolve(np.clip(vo_env, 0, 1), np.ones(k) / k, mode="same")
duck = np.maximum(duck, np.convolve(np.clip(vo_env, 0, 1), np.ones(k // 3) / (k // 3), mode="same"))
music_gain = 0.62 - 0.42 * np.clip(duck * 1.4, 0, 1)  # ~ -10 dB under narration

# ───────────── sound effects ─────────────
sfx = np.zeros(N)


def click_sfx():
    t = tt(0.05)
    return (np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 160) + 0.6 * hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 300)) * 0.5


def key_sfx():
    t = tt(0.035)
    f = 1500 + rng.uniform(-250, 250)
    return (0.6 * np.sin(2 * np.pi * f * t) * np.exp(-t * 220) + 0.5 * bp(rng.standard_normal(len(t)), 2500, 7000) * np.exp(-t * 260)) * 0.22


def whoosh():
    t = tt(0.7)
    n = rng.standard_normal(len(t))
    sweep = np.zeros_like(n)
    seg = len(t) // 14
    for s in range(14):
        lo = 300 + s * 220
        part = bp(n[s * seg:(s + 1) * seg + 200], lo, lo * 2.5)[: seg]
        sweep[s * seg: s * seg + len(part)] = part
    env = np.sin(np.pi * np.minimum(1, t / 0.7)) ** 2
    return sweep * env * 0.5


def chime():
    s = bell(note(88), 1.4) * 0.5
    add_s = np.zeros(int(1.6 * SR))
    add(add_s, s, 0)
    add(add_s, bell(note(93), 1.4) * 0.45, 0.09)
    return add_s * 0.32


def boom():
    t = tt(1.6)
    f = 40 + 60 * np.exp(-t * 10)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.4)
    s += 0.3 * lp(rng.standard_normal(len(t)), 400) * np.exp(-t * 5)
    s += 0.25 * bell(note(81), 1.6)[: len(t)]
    return s * 0.8


def riser(sec=1.2):
    t = tt(sec)
    n = rng.standard_normal(len(t))
    return hp(n, 1200) * (t / sec) ** 2 * 0.18


add(sfx, riser(1.0), max(0.0, 0.9 - 1.0), 1.0)
for e in ev:
    at = t_of(e["frame"])
    if e["type"] == "click":
        add(sfx, click_sfx(), at)
    elif e["type"] == "key":
        add(sfx, key_sfx(), at)
    elif e["type"] == "cut" and at > 0.5:
        add(sfx, whoosh(), at - 0.35, 0.9)
    elif e["type"] == "success":
        add(sfx, chime(), at)
    elif e["type"] == "logoHit":
        add(sfx, boom(), at)

# ───────────── master ─────────────
mix_mono_music = music_bus * music_gain
left = vo * 0.95 + mix_mono_music + sfx * 0.85
right = vo * 0.95 + mix_mono_music + sfx * 0.85
# subtle width on the music only
delay = int(0.011 * SR)
right[delay:] += 0.08 * music[:-delay] * music_gain[delay:]
left -= 0.04 * np.concatenate([np.zeros(delay), music[:-delay]]) * music_gain
st = np.stack([left, right], axis=1)
fade = int(1.2 * SR)
st[-fade:] *= np.linspace(1, 0, fade)[:, None]
st = np.tanh(st * 1.1) / np.tanh(1.1)
st /= max(1e-6, np.max(np.abs(st))) / 0.89
sf.write(WORK / "mix.wav", st.astype(np.float32), SR, subtype="PCM_24")
print("mix:", WORK / "mix.wav", f"{DUR:.1f} s")
