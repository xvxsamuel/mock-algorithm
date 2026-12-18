"""Builds the hut's sound effects from CC0 recordings.

    py scripts/sound-pipeline/build.py              build every clip
    py scripts/sound-pipeline/build.py door paper   only clips whose name starts so

Each entry in CLIPS names a recording and the piece of it to use. The script
downloads it into cache.local/ (not committed), cuts and cleans the piece, and
writes src/assets/sounds/<name>.mp3 and CREDITS.md.

A recording is a Freesound sound (its number: we get its preview, which is
compressed) or a BigSoundBank sound ("bsb:<number>": we get the piece itself,
uncompressed).

Needs Python 3.10+, numpy, scipy, and ffmpeg and curl on PATH.
"""

from __future__ import annotations

import html
import json
import re
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy import ndimage, signal

HERE = Path(__file__).resolve().parent
RAW = HERE / "cache.local"
OUT = HERE.parents[1] / "src" / "assets" / "sounds"
CC0 = "creativecommons.org/publicdomain/zero/1.0/"
AGENT = "Mozilla/5.0 (compatible; sound-fetch)"

BSB = "https://bigsoundbank.com"

SR = 44100
# How loud the files are, in LUFS: loudness as the ear weighs it (EBU R 128,
# the measure broadcast and game mixers use). Every file comes out equally
# loud, so the gains in src/hooks/sound.ts are the whole mix. One-shots:
# their loudest 0.4 s, and low enough that the sharpest click (an ember, the
# geiger tick) gets there without clipping. Loops: the whole loop.
SHOT_LUFS = -33.0
LOOP_LUFS = -27.0
PEAK_DB = -1.0
# A loop's file starts and ends with this much of the loop again, so the
# silence an mp3 adds at both ends never lands inside the part that repeats.
# Keep it the same as LOOP_PAD in src/hooks/sound.ts.
LOOP_PAD = 0.5
LOOP_BLEND = 2.0


@dataclass
class Clip:
    name: str
    # A Freesound number, or "bsb:<number>" for a BigSoundBank sound.
    src: int | str
    # Seconds in the source. None is the whole sound.
    cut: tuple[float, float] | None = None
    kind: str = "shot"  # shot | loop | impulse
    stereo: bool = False
    highpass: float = 0
    lowpass: float = 0
    # A stretch of the source with only its background noise in it: that
    # noise is then taken out of the clip.
    hush: tuple[float, float] | None = None
    # Above 1 plays it faster and higher, below 1 slower and lower.
    speed: float = 1.0
    # Cut the silence off both ends.
    trim: bool = True
    fade_out: float = 0.08
    # LUFS on top of the standard loudness.
    level: float = 0
    # For loops: how long the part that repeats is, in seconds.
    loop: float = 0
    rate: int = SR
    # 0 lets the encoder choose (about 60 kbit/s a channel).
    kbps: int = 0


def at(moment: float, before: float, after: float) -> tuple[float, float]:
    return (moment - before, moment + after)


# Where each tick and each tock of the clock starts in its recording.
TICKS = (0.016, 2.066, 4.109, 6.167, 8.214, 10.259, 12.310, 14.360)
TOCKS = (1.089, 3.132, 5.184, 7.231, 9.281, 11.327, 13.379, 15.429)


CLIPS: list[Clip] = [
    # --- What is always there -------------------------------------------
    Clip("bed-fire", 635542, (12, 34.5), "loop", highpass=90, loop=20, kbps=128),
    # A forest at four in the afternoon, in stereo. Without the far road and
    # the wind, which lie below the lowest bird.
    Clip("bed-birds", "bsb:2684", (550, 612.5), "loop", stereo=True, highpass=900, loop=60, kbps=160),
    # A quiet layer of leaves and insects to bridge the birds and the wind.
    Clip("bed-forest", 613995, (31, 70), "loop", stereo=True, highpass=165, loop=36, kbps=160),
    Clip("bed-wind", 728737, (113, 146), "loop", stereo=True, highpass=65, loop=30, kbps=144),
    Clip("bed-whistle", 728737, (53, 86), "loop", loop=30, kbps=96),
    Clip("bed-rumble", 872557, (6, 28.5), "loop", highpass=30, lowpass=400, loop=20, rate=22050, kbps=32),
    # Without the 15.6 kHz whistle of the picture tube: young ears hear it.
    Clip("bed-hum", 799662, (1, 8), "loop", lowpass=9000, loop=4),
    # --- The wall clock: alternate one tick or tock each second. An old wooden clock
    #     recorded close, each beat cut whole with the ring of its case -----
    *[
        Clip(f"tick-{i + 1}", 790019, at(t, 0.01, 0.78), trim=False, highpass=75, fade_out=0.36, kbps=160)
        for i, t in enumerate(TICKS)
    ],
    *[
        Clip(f"tock-{i + 1}", 790019, at(t, 0.01, 0.78), trim=False, highpass=75, fade_out=0.36, kbps=160)
        for i, t in enumerate(TOCKS)
    ],
    # --- The room --------------------------------------------------------
    Clip("pickup", 687140, (6.85, 7.8), hush=(2.0, 3.1), highpass=120, fade_out=0.15),
    Clip("paper-1", 464302),
    Clip("paper-2", 118617, (3.55, 4.5), hush=(0.2, 1.8), highpass=250, fade_out=0.12),
    Clip("paper-3", 118617, (5.25, 6.12), hush=(0.2, 1.8), highpass=250, fade_out=0.12),
    Clip("paper-4", 118617, (6.62, 7.7), hush=(0.2, 1.8), highpass=250, fade_out=0.12),
    Clip("chain-1", 841402, (0.0, 0.6), speed=0.85, trim=False, fade_out=0.2),
    Clip("chain-2", 841402, (0.9, 1.5), speed=0.85, trim=False, fade_out=0.2),
    Clip("clink-1", 682154, (0, 1.3), fade_out=0.3),
    Clip("clink-2", 682155, (0, 1.3), fade_out=0.3),
    Clip("clink-3", 682153, (0, 1.3), fade_out=0.3),
    Clip("drag-1", 377016, (5.6, 7.25), highpass=60, fade_out=0.25),
    Clip("drag-2", 377016, (2.1, 5.25), highpass=60, fade_out=0.25),
    Clip("drag-3", 377016, (9.35, 12.6), highpass=60, fade_out=0.3),
    Clip("drag-4", 377016, (15.5, 18.35), highpass=60, fade_out=0.3),
    Clip("drag-5", 377016, (18.05, 21.0), highpass=60, fade_out=0.3),
    Clip("thump-1", 653370, highpass=40),
    Clip("thump-2", 332668, highpass=40),
    Clip("door-1", 778449, (0, 0.62), highpass=120),
    Clip("door-2", 778448, highpass=120),
    Clip("door-3", 778447, highpass=120),
    Clip("door-4", 778446, highpass=120),
    Clip("scratch-1", 443536, highpass=150),
    Clip("scratch-2", 443538, highpass=150),
    Clip("scratch-3", 443543, highpass=150),
    Clip("knock-1", 543233, (2.42, 3.05), highpass=80),
    Clip("knock-2", 543233, (3.6, 4.3), highpass=80),
    Clip("lock-1", 632487),
    Clip("lock-2", 632486),
    Clip("lock-3", 536413, (0.66, 0.98)),
    Clip("puff", 204531, (2.6, 4.0), highpass=80, fade_out=0.25),
    *[
        Clip(f"ember-{i + 1}", 508845, at(t, 0.015, 0.35), highpass=200,
             trim=False, fade_out=0.2)
        for i, t in enumerate((105.71, 19.39, 52.66, 124.27, 89.62, 8.65))
    ],
    Clip("creak-1", 590163, (0, 2.6), highpass=150, fade_out=0.3),
    Clip("creak-2", 590164, (0, 2.3), highpass=150, fade_out=0.3),
    Clip("creak-3", 590166, (0, 1.2), highpass=150, fade_out=0.2),
    Clip("creak-4", 590169, (0, 1.6), highpass=150, fade_out=0.3),
    Clip("creak-5", 590170, (0, 2.4), highpass=150, fade_out=0.3),
    Clip("creak-6", 590171, (0, 1.5), highpass=150, fade_out=0.3),
    # --- Outside the window ----------------------------------------------
    *[
        Clip(f"servo-{i + 1}", 784978, cut, highpass=300, fade_out=0.1)
        for i, cut in enumerate(((0.9, 1.98), (7.48, 8.62), (14.41, 15.55), (16.05, 16.76)))
    ],
    Clip("step-1", 384873),
    Clip("step-2", 384876),
    Clip("step-3", 384877),
    Clip("step-4", 384879),
    # --- The system: the feed's own machinery, and the phone dying --------
    Clip("boot", 628246, highpass=150),
    Clip("hud-1", 628243, (0.05, 0.43), highpass=150, trim=False, fade_out=0.1),
    Clip("hud-2", 628243, (0.45, 0.74), highpass=150, trim=False, fade_out=0.1),
    Clip("hud-3", 628243, (0.755, 1.0), highpass=150, trim=False, fade_out=0.1),
    Clip("relay-1", 740251, trim=False, fade_out=0.01),
    Clip("relay-2", 740253, trim=False, fade_out=0.01),
    *[
        Clip(f"geiger-{i + 1}", 616514, at(t, 0.004, 0.05), highpass=300,
             trim=False, fade_out=0.035)
        for i, t in enumerate((1.553, 3.106, 9.508, 10.913))
    ],
    Clip("static-1", 472372, (0.02, 0.55), trim=False, fade_out=0.14),
    Clip("static-2", 454259, (4.88, 5.22), fade_out=0.05),
    Clip("crt", 693861, (0, 0.26), fade_out=0.05),
    Clip("boom", 332670, highpass=35),
    # --- How the room answers: an echo of a real living room, played back
    #     slower so the room is a little bigger and darker ----------------
    Clip("room", 645089, (0, 0.55), "impulse", stereo=True, speed=1 / 1.4),
]


# --- Getting the recordings ---------------------------------------------


def get(url: str) -> bytes:
    # A long preview comes slowly: Freesound gives about 80 KB a second.
    done = subprocess.run(
        ["curl", "-sSL", "--fail", "-A", AGENT, "--max-time", "900", url],
        capture_output=True,
        check=True,
    )
    return done.stdout


def folder_of(sound: int | str) -> Path:
    return RAW / str(sound).replace(":", "-")


def fetch_bsb(sound: str) -> dict:
    """A BigSoundBank sound's details. Its audio is fetched piece by piece."""
    folder = folder_of(sound)
    meta_path = folder / "meta.json"
    if meta_path.exists():
        return json.loads(meta_path.read_text(encoding="utf-8"))
    number = sound.removeprefix("bsb:")
    page = get(f"{BSB}/s{number}.html").decode("utf-8", "replace")
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page)))
    title = re.search(r"<h1[^>]*>(.*?)<a ", page, re.S)
    author = re.search(r"Author : (.+?) Sound number", text)
    url = re.search(r"rel=.canonical. href=.([^'\"]+)", page)
    if title is None or author is None or url is None:
        raise SystemExit(f"{sound}: could not read its BigSoundBank page")
    if "License CC0 (public domain)" not in text:
        raise SystemExit(f"{sound}: not CC0; pick another sound")
    folder.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", title.group(1))))
    meta = {
        "id": sound,
        "title": name.replace("\xa0", " ").strip(),
        "author": author.group(1).strip().title(),
        "url": url.group(1),
        "licences": [CC0],
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8", newline="\n")
    return meta


def fetch(sound: int | str) -> dict:
    """The sound's details, downloading its preview first if it is not here."""
    if isinstance(sound, str):
        return fetch_bsb(sound)
    folder = folder_of(sound)
    meta_path = folder / "meta.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if meta.get("file"):
            return meta
    page = get(f"https://freesound.org/s/{sound}/").decode("utf-8", "replace")
    previews = set(re.findall(r"https://cdn\.freesound\.org/previews/[^\"']+", page))
    licences = sorted(set(re.findall(r"creativecommons\.org/[a-z/0-9.\-+]+", page)))
    title = re.search(r"<title>Freesound - (.*?) by (.*?)\s*</title>", page, re.S)
    mp3 = next((p for p in sorted(previews) if p.endswith("-hq.mp3")), None)
    if mp3 is None or title is None:
        raise SystemExit(f"{sound}: no preview on its Freesound page")
    if licences != [CC0]:
        raise SystemExit(f"{sound}: not CC0 ({licences}); pick another sound")
    folder.mkdir(parents=True, exist_ok=True)
    # The ogg preview is encoded at a higher quality than the mp3 one.
    (folder / "preview.ogg").write_bytes(get(mp3[:-4] + ".ogg"))
    meta = {
        "id": str(sound),
        "title": html.unescape(title.group(1).strip()),
        "author": html.unescape(title.group(2).strip()),
        "url": f"https://freesound.org/s/{sound}/",
        "licences": licences,
        "file": "preview.ogg",
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8", newline="\n")
    time.sleep(0.6)
    return meta


def piece_of(sound: str, cut: tuple[float, float]) -> tuple[Path, float]:
    """A stretch of a BigSoundBank recording, uncompressed, and where in the
    recording it starts. Only that stretch is downloaded: the whole of a
    long recording is hundreds of MB."""
    fetch(sound)
    start = max(cut[0] - 1, 0)
    end = cut[1] + 1
    path = folder_of(sound) / f"piece-{start:g}-{end:g}.flac"
    if not path.exists():
        number = sound.removeprefix("bsb:")
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-user_agent", AGENT, "-ss", f"{start:g}",
             "-t", f"{end - start:g}", "-i", f"{BSB}/UPLOAD/flac/{number}.flac",
             "-codec:a", "flac", str(path)],
            check=True,
        )
    return path, start


def decode(clip: Clip) -> tuple[np.ndarray, float]:
    """The recording as (samples, channels), -1 to 1, and the second of the
    recording it starts at."""
    if isinstance(clip.src, str):
        if clip.cut is None:
            raise SystemExit(f"{clip.name}: a BigSoundBank clip needs a cut")
        path, start = piece_of(clip.src, clip.cut)
    else:
        path, start = folder_of(clip.src) / fetch(clip.src)["file"], 0.0
    channels = 2 if clip.stereo else 1
    done = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path),
         "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    )
    x = np.frombuffer(done.stdout, dtype=np.float32).reshape(-1, channels).astype(np.float64)
    return x, start


# --- Working on the sound ------------------------------------------------


def db(value: float) -> float:
    return 20 * np.log10(max(value, 1e-9))


def gain_of(decibels: float) -> float:
    return 10 ** (decibels / 20)


def filtered(x: np.ndarray, kind: str, hz: float) -> np.ndarray:
    sos = signal.butter(2, hz, kind, fs=SR, output="sos")
    return signal.sosfiltfilt(sos, x, axis=0)


def hushed(x: np.ndarray, noise: np.ndarray) -> np.ndarray:
    """Takes the steady background noise out: whatever is not clearly louder
    than the noise alone is turned down by 18 dB."""
    out = np.empty_like(x)
    for ch in range(x.shape[1]):
        _, _, spec = signal.stft(x[:, ch], SR, nperseg=1024, noverlap=768)
        _, _, quiet = signal.stft(noise[:, ch], SR, nperseg=1024, noverlap=768)
        floor = np.abs(quiet).mean(axis=1, keepdims=True)
        size = np.abs(spec)
        keep = np.clip((size - 2.5 * floor) / np.maximum(size, 1e-12), gain_of(-18), 1)
        keep = ndimage.uniform_filter(keep, size=(3, 5))
        _, back = signal.istft(spec * keep, SR, nperseg=1024, noverlap=768)
        out[:, ch] = np.pad(back, (0, max(len(x) - len(back), 0)))[: len(x)]
    return out


def respeed(x: np.ndarray, speed: float) -> np.ndarray:
    if abs(speed - 1) < 1e-6:
        return x
    return signal.resample_poly(x, 1000, round(1000 * speed), axis=0)


def trimmed(x: np.ndarray) -> np.ndarray:
    """Without the silence before the sound starts and after it has died."""
    size = np.abs(x).max(axis=1)
    loud = np.where(size > size.max() * gain_of(-42))[0]
    start = max(loud[0] - int(0.006 * SR), 0)
    end = min(loud[-1] + int(0.05 * SR), len(x))
    return x[start:end]


def faded(x: np.ndarray, fade_in: float, fade_out: float) -> np.ndarray:
    x = x.copy()
    a = min(int(fade_in * SR), len(x) // 2)
    b = min(int(fade_out * SR), len(x) // 2)
    if a > 0:
        x[:a] *= np.linspace(0, 1, a)[:, None] ** 2
    if b > 0:
        x[-b:] *= np.linspace(1, 0, b)[:, None] ** 2
    return x


def limited(x: np.ndarray, ceiling: float) -> np.ndarray:
    """Turns the few peaks above `ceiling` down, a few ms around each."""
    size = ndimage.maximum_filter1d(np.abs(x).max(axis=1), int(0.004 * SR))
    gain = np.minimum(ceiling / np.maximum(size, 1e-12), 1)
    gain = ndimage.uniform_filter1d(gain, int(0.004 * SR))
    return x * gain[:, None]


def k_weighting() -> np.ndarray:
    """The ear's filter of EBU R 128 (ITU-R BS.1770): highs count for more,
    and what is too low to hear for nothing."""

    def stage(b: list[float], a: list[float]) -> list[float]:
        return [b[0] / a[0], b[1] / a[0], b[2] / a[0], 1.0, a[1] / a[0], a[2] / a[0]]

    k = np.tan(np.pi * 1681.974450955533 / SR)
    q = 0.7071752369554196
    high = 10 ** (3.999843853973347 / 20)
    mid = high**0.4996667741545416
    shelf = stage(
        [high + mid * k / q + k * k, 2 * (k * k - high), high - mid * k / q + k * k],
        [1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k],
    )
    k = np.tan(np.pi * 38.13547087602444 / SR)
    q = 0.5003270373238773
    low_cut = stage([1, -2, 1], [1 + k / q + k * k, 2 * (k * k - 1), 1 - k / q + k * k])
    return np.array([shelf, low_cut])


K_WEIGHTING = k_weighting()


def loudness(x: np.ndarray, seconds: float = 0) -> float:
    """How loud it sounds in each ear, in LUFS: the whole of it, or its
    loudest stretch of `seconds` (a shorter sound counts as one that long).
    A stereo file counts by the mean of its two sides, not their sum as in
    the standard: a mono file plays in both ears too."""
    power = (signal.sosfilt(K_WEIGHTING, x, axis=0) ** 2).mean(axis=1)
    if seconds:
        span = int(seconds * SR)
        power = np.pad(power, (0, max(span - len(power), 0)))
        sums = np.cumsum(np.concatenate([[0.0], power]))
        mean = ((sums[span:] - sums[:-span]) / span).max()
    else:
        mean = power.mean()
    return -0.691 + 10 * float(np.log10(max(mean, 1e-12)))


def as_loop(x: np.ndarray, seconds: float) -> np.ndarray:
    """A piece that repeats without a seam: its end is blended into its
    start. Returned with LOOP_PAD of itself again at both ends."""
    length = int(seconds * SR)
    blend = int(LOOP_BLEND * SR)
    if len(x) < length + blend:
        raise SystemExit(f"loop needs {seconds + LOOP_BLEND:.1f} s of sound")
    loop = x[:length].copy()
    ramp = np.linspace(0, np.pi / 2, blend)[:, None]
    loop[:blend] = x[:blend] * np.sin(ramp) + x[length : length + blend] * np.cos(ramp)
    pad = int(LOOP_PAD * SR)
    return np.concatenate([loop[-pad:], loop, loop[:pad]])


def encode(x: np.ndarray, path: Path, clip: Clip) -> None:
    quality = ["-b:a", f"{clip.kbps}k"] if clip.kbps else ["-q:a", "5"]
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR),
         "-ac", str(x.shape[1]), "-i", "-", "-ar", str(clip.rate),
         "-codec:a", "libmp3lame", *quality, "-map_metadata", "-1",
         "-id3v2_version", "0", str(path)],
        input=x.astype(np.float32).tobytes(),
        check=True,
    )


def build(clip: Clip) -> str:
    x, start = decode(clip)
    if clip.hush is not None:
        a, b = (int(t * SR) for t in clip.hush)
        x = hushed(x, x[a:b])
    if clip.highpass:
        x = filtered(x, "highpass", clip.highpass)
    if clip.lowpass:
        x = filtered(x, "lowpass", clip.lowpass)
    if clip.cut is not None:
        a, b = (int(max(t - start, 0) * SR) for t in clip.cut)
        x = x[a:b]
    x = respeed(x, clip.speed)

    note = ""
    if clip.kind == "loop":
        x = as_loop(x, clip.loop)
        x = x * gain_of(LOOP_LUFS + clip.level - loudness(x))
        x = limited(x, gain_of(PEAK_DB - 2))
        loud = loudness(x)
    elif clip.kind == "impulse":
        # Keep the whole dying echo: only the silence before it goes.
        size = np.abs(x).max(axis=1)
        x = faded(x[max(int(np.argmax(size > size.max() * 0.05)) - 32, 0) :], 0, 0.2)
        x = x * 0.9 / np.abs(x).max()
        loud = loudness(x)
    else:
        if clip.trim:
            x = trimmed(x)
        x = faded(x, 0.004, clip.fade_out)
        gain = gain_of(SHOT_LUFS + clip.level - loudness(x, 0.4))
        ceiling = gain_of(PEAK_DB) / np.abs(x).max()
        if gain > ceiling:
            # Too sharp a click to be this loud without clipping.
            note = "  QUIETER THAN THE REST"
        x = x * min(gain, ceiling)
        loud = loudness(x, 0.4)

    path = OUT / f"{clip.name}.mp3"
    encode(x, path, clip)
    return (
        f"{clip.name:<12} {len(x) / SR:6.2f} s  peak {db(np.abs(x).max()):6.1f} dB"
        f"  {loud:6.1f} LUFS  {path.stat().st_size / 1024:6.1f} KB{note}"
    )


def write_credits() -> None:
    by_source: dict[int | str, list[str]] = {}
    for clip in CLIPS:
        by_source.setdefault(clip.src, []).append(clip.name)
    lines = [
        "# Sound credits",
        "",
        "Every sound here is cut from a recording that its author gave to the",
        "public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/))",
        "on [Freesound](https://freesound.org) or [BigSoundBank](https://bigsoundbank.com).",
        "CC0 asks for no credit; the list is here so each sound can be traced",
        "and swapped.",
        "",
        "This file is written by `scripts/sound-pipeline/build.py`, which also",
        "says which piece of each recording is used.",
        "",
    ]
    for source, names in by_source.items():
        meta = fetch(source)
        files = ", ".join(f"`{name}`" for name in names)
        lines.append(f"- {files}: [{meta['title']}]({meta['url']}) by {meta['author']}")
    (OUT / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    wanted = sys.argv[1:]
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for clip in CLIPS:
        if wanted and not any(clip.name.startswith(prefix) for prefix in wanted):
            continue
        print(build(clip))
    for path in OUT.glob("*.mp3"):
        total += path.stat().st_size
    write_credits()
    print(f"{len(list(OUT.glob('*.mp3')))} files, {total / 1024:.0f} KB in {OUT}")


if __name__ == "__main__":
    main()
