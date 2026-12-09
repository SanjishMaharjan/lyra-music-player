"""Chord detection for Lyra.

Two engines:
  * "btc"    – BTC, a bi-directional transformer for chord recognition (ISMIR 2019), loaded from
               Hugging Face (puar-playground/btc-chord). Most accurate; needs torch + transformers.
  * "chroma" – a lightweight fallback: harmonic chroma features matched against major/minor chord
               templates, smoothed with a Viterbi pass. Needs only librosa; less accurate on dense mixes.

Both return the same shape: a list of {"start": s, "end": s, "chord": "C", ...} segments plus a key.
"""
from __future__ import annotations

import os
from functools import lru_cache

import numpy as np

NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FLAT_TO_SHARP = {"Db": "C#", "Eb": "D#", "Gb": "F#", "Ab": "G#", "Bb": "A#", "Cb": "B", "Fb": "E"}


# ---------------------------------------------------------------- labels
def normalize_label(label: str) -> str:
    """Map engine labels ("C:maj", "A:min7", "Bb", "N") to Lyra's names ("C", "Am7", "A#", "N")."""
    if not label or label in ("N", "X"):
        return "N"
    root, _, quality = label.partition(":")
    root = FLAT_TO_SHARP.get(root, root)
    q = quality.split("/")[0]
    suffix = {
        "": "", "maj": "", "min": "m", "7": "7", "maj7": "maj7", "min7": "m7", "dim": "dim",
        "aug": "aug", "sus2": "sus2", "sus4": "sus4", "dim7": "dim7", "hdim7": "m7b5",
        "maj6": "6", "min6": "m6",
    }.get(q, "m" if q.startswith("min") else "")
    return root + suffix


def merge_segments(segs: list[dict], min_len: float = 0.6) -> list[dict]:
    """Join repeats and fold very short blips into their neighbours."""
    out: list[dict] = []
    for s in segs:
        if out and out[-1]["chord"] == s["chord"]:
            out[-1]["end"] = s["end"]
        else:
            out.append(dict(s))
    changed = True
    while changed and len(out) > 1:
        changed = False
        for i, s in enumerate(out):
            if s["end"] - s["start"] < min_len:
                j = i - 1 if i > 0 else i + 1
                lo, hi = sorted((i, j))
                out[lo]["end"] = out[hi]["end"]
                out[lo]["chord"] = out[j]["chord"]
                del out[hi]
                changed = True
                break
        merged: list[dict] = []
        for s in out:
            if merged and merged[-1]["chord"] == s["chord"]:
                merged[-1]["end"] = s["end"]
            else:
                merged.append(s)
        out = merged
    return [{"start": round(s["start"], 2), "end": round(s["end"], 2), "chord": s["chord"]} for s in out]


# ---------------------------------------------------------------- key
_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def estimate_key(chroma_mean: np.ndarray) -> str:
    """Krumhansl–Schmuckler key profiles correlated with the song's average chroma."""
    best, name = -2.0, "C"
    for i in range(12):
        for prof, suffix in ((_MAJOR, ""), (_MINOR, "m")):
            r = np.corrcoef(np.roll(prof, i), chroma_mean)[0, 1]
            if r > best:
                best, name = r, NOTES[i] + suffix
    return name


# ---------------------------------------------------------------- chroma engine
def _templates() -> tuple[np.ndarray, list[str]]:
    labels, rows = [], []
    for i, n in enumerate(NOTES):
        for intervals, suffix in (((0, 4, 7), ""), ((0, 3, 7), "m")):
            t = np.zeros(12)
            for k, w in zip(intervals, (1.0, 0.8, 0.9)):
                t[(i + k) % 12] = w
            rows.append(t / np.linalg.norm(t))
            labels.append(n + suffix)
    return np.array(rows), labels


def detect_chroma(path: str) -> dict:
    import librosa

    y, sr = librosa.load(path, sr=22050, mono=True)
    if y.size == 0:
        return {"engine": "chroma", "key": None, "chords": []}
    harmonic = librosa.effects.harmonic(y, margin=3)
    hop = 4096
    chroma = librosa.feature.chroma_cqt(y=harmonic, sr=sr, hop_length=hop, bins_per_octave=36)
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    n = min(chroma.shape[1], rms.shape[0])
    chroma, rms = chroma[:, :n], rms[:n]

    T, labels = _templates()
    norm = chroma / (np.linalg.norm(chroma, axis=0, keepdims=True) + 1e-9)
    sim = T @ norm  # (24, frames)
    # "no chord" when it's near-silent
    quiet = rms < (0.08 * (np.percentile(rms, 95) + 1e-9))
    probs = np.exp(sim * 12)
    probs = np.vstack([probs, np.where(quiet, probs.max(axis=0) * 2, 1e-6)])
    probs /= probs.sum(axis=0, keepdims=True)
    trans = librosa.sequence.transition_loop(probs.shape[0], 0.97)
    path_idx = librosa.sequence.viterbi(probs, trans)
    all_labels = labels + ["N"]
    times = librosa.frames_to_time(np.arange(n + 1), sr=sr, hop_length=hop)
    segs = [{"start": float(times[i]), "end": float(times[i + 1]), "chord": all_labels[k]} for i, k in enumerate(path_idx)]
    return {"engine": "chroma", "key": estimate_key(chroma.mean(axis=1)), "chords": merge_segments(segs)}


# ---------------------------------------------------------------- BTC engine
@lru_cache(maxsize=1)
def _btc_model():
    from transformers import AutoModel  # type: ignore

    return AutoModel.from_pretrained(os.environ.get("BTC_MODEL", "puar-playground/btc-chord"), trust_remote_code=True)


def detect_btc(path: str) -> dict:
    raw = _btc_model().predict(path)
    segs = [{"start": float(s["start"]), "end": float(s["end"]), "chord": normalize_label(s["chord"])} for s in raw]
    key = None
    try:
        import librosa

        y, sr = librosa.load(path, sr=22050, mono=True, duration=120)
        key = estimate_key(librosa.feature.chroma_cqt(y=y, sr=sr).mean(axis=1))
    except Exception:
        pass
    return {"engine": "btc", "key": key, "chords": merge_segments(segs, min_len=0.4)}


def detect(path: str, engine: str | None = None) -> dict:
    """Use BTC when it's installed and loads; otherwise the chroma engine."""
    engine = engine or os.environ.get("CHORD_ENGINE", "auto")
    if engine in ("auto", "btc"):
        try:
            return detect_btc(path)
        except Exception as e:  # missing torch/transformers, no network for the weights, …
            if engine == "btc":
                raise
            print(f"[lyra-chords] BTC unavailable ({type(e).__name__}: {e}); using chroma engine")
    return detect_chroma(path)
