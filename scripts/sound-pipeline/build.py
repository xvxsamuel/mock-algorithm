"""Builds the hut's sound effects from CC0 recordings on Freesound.

    py scripts/sound-pipeline/build.py              build every clip
    py scripts/sound-pipeline/build.py door paper   only clips whose name starts so

Each entry in CLIPS names a Freesound sound and the piece of it to use. The
script downloads that sound's preview into cache.local/ (not committed), cuts and
cleans the piece, and writes src/assets/sounds/<name>.mp3 and CREDITS.md.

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

SR = 44100
# How loud the files are, so that the gains in src/hooks/sound.ts mean the
# same for every clip. One-shots: their loudest 50 ms. Loops: the whole loop.
SHOT_DB = -18.0
LOOP_DB = -26.0
PEAK_DB = -1.0
# A loop's file starts and ends with this much of the loop again, so the
# silence an mp3 adds at both ends never lands inside the part that repeats.
# Keep it the same as LOOP_PAD in src/hooks/sound.ts.
LOOP_PAD = 0.5
LOOP_BLEND = 2.0


@dataclass
class Clip:
    name: str
    src: int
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
    # dB on top of the standard level.
    level: float = 0
    # For loops: how long the part that repeats is, in seconds.
    loop: float = 0
    rate: int = SR
    # 0 lets the encoder choose (about 60 kbit/s a channel).
    kbps: int = 0


def at(src: int, moment: float, before: float, after: float) -> tuple[float, float]:
    return (moment - before, moment + after)


CLIPS: list[Clip] = [
    # --- What is always there -------------------------------------------
    Clip("bed-fire", 635542, (12, 34.5), "loop", highpass=110, loop=20),
    Clip("bed-birds", 613995, (222, 250.5), "loop", highpass=700, loop=26),
    Clip("bed-wind", 728737, (113, 146), "loop", stereo=True, loop=30, rate=22050, kbps=56),
    Clip("bed-whistle", 728737, (53, 86), "loop", loop=30, rate=22050, kbps=40),
    Clip("bed-rumble", 872557, (6, 28.5), "loop", highpass=30, lowpass=400, loop=20, rate=22050, kbps=32),
    # Without the 15.6 kHz whistle of the picture tube: young ears hear it.
    Clip("bed-hum", 799662, (1, 8), "loop", lowpass=9000, loop=4),
    # --- The wall clock: one tick and one tock a second ------------------
    *[
        Clip(f"tick-{i + 1}", 453159, at(453159, t, 0.012, 0.22), hush=(4.42, 4.7),
             highpass=200, lowpass=7000, trim=False, fade_out=0.14)
        for i, t in enumerate((4.248, 5.248, 6.248))
    ],
    *[
        Clip(f"tock-{i + 1}", 453159, at(453159, t, 0.012, 0.22), hush=(4.42, 4.7),
             highpass=200, lowpass=7000, trim=False, fade_out=0.14)
        for i, t in enumerate((4.744, 5.744, 6.744))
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
        Clip(f"ember-{i + 1}", 508845, at(508845, t, 0.015, 0.35), highpass=200,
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
        Clip(f"geiger-{i + 1}", 616514, at(616514, t, 0.004, 0.05), highpass=300,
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
    done = subprocess.run(
        ["curl", "-sSL", "--fail", "-A", AGENT, "--max-time", "120", url],
        capture_output=True,
        check=True,
    )
    return done.stdout


def fetch(sound: int) -> dict:
    """The sound's details, downloading its preview first if it is not here."""
    folder = RAW / str(sound)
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


def decode(sound: int, stereo: bool) -> np.ndarray:
    """The whole recording as (samples, channels), -1 to 1."""
    meta = fetch(sound)
    channels = 2 if stereo else 1
    done = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(RAW / str(sound) / meta["file"]),
         "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(done.stdout, dtype=np.float32).reshape(-1, channels).astype(np.float64)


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


def loudest(x: np.ndarray, seconds: float) -> float:
    """The level of the loudest stretch of this length."""
    mono = x.mean(axis=1) ** 2
    span = min(int(seconds * SR), len(mono))
    sums = np.convolve(mono, np.ones(span) / span, "valid")
    return float(np.sqrt(sums.max()))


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
    x = decode(clip.src, clip.stereo)
    if clip.hush is not None:
        a, b = (int(t * SR) for t in clip.hush)
        x = hushed(x, x[a:b])
    if clip.highpass:
        x = filtered(x, "highpass", clip.highpass)
    if clip.lowpass:
        x = filtered(x, "lowpass", clip.lowpass)
    if clip.cut is not None:
        a, b = (int(max(t, 0) * SR) for t in clip.cut)
        x = x[a:b]
    x = respeed(x, clip.speed)

    if clip.kind == "loop":
        x = as_loop(x, clip.loop)
        x = x * gain_of(LOOP_DB + clip.level) / np.sqrt((x.mean(axis=1) ** 2).mean())
        x = limited(x, gain_of(PEAK_DB - 2))
    elif clip.kind == "impulse":
        # Keep the whole dying echo: only the silence before it goes.
        size = np.abs(x).max(axis=1)
        x = faded(x[max(int(np.argmax(size > size.max() * 0.05)) - 32, 0) :], 0, 0.2)
        x = x * 0.9 / np.abs(x).max()
    else:
        if clip.trim:
            x = trimmed(x)
        x = faded(x, 0.004, clip.fade_out)
        gain = gain_of(SHOT_DB + clip.level) / loudest(x, 0.05)
        x = x * min(gain, gain_of(PEAK_DB) / np.abs(x).max())

    path = OUT / f"{clip.name}.mp3"
    encode(x, path, clip)
    return (
        f"{clip.name:<12} {len(x) / SR:6.2f} s  peak {db(np.abs(x).max()):6.1f}"
        f"  loud {db(loudest(x, 0.05)):6.1f}  all {db(np.sqrt((x ** 2).mean())):6.1f}"
        f"  {path.stat().st_size / 1024:6.1f} KB"
    )


def write_credits() -> None:
    by_source: dict[int, list[str]] = {}
    for clip in CLIPS:
        by_source.setdefault(clip.src, []).append(clip.name)
    lines = [
        "# Sound credits",
        "",
        "Every sound here is cut from a recording that its author gave to the",
        "public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/))",
        "on [Freesound](https://freesound.org). CC0 asks for no credit; the list",
        "is here so each sound can be traced and swapped.",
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
