"""Run: cd server && python -m pytest -q   (or: python tests/test_detect.py)"""
import os
import sys
import tempfile

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from detect import detect_chroma, merge_segments, normalize_label  # noqa: E402

SR = 22050
FREQ = {"C": 261.63, "D": 293.66, "E": 329.63, "F": 349.23, "G": 392.0, "A": 440.0, "B": 493.88}


def tone(f, secs):
    t = np.arange(int(SR * secs)) / SR
    # a few harmonics so it sounds (and analyses) like an instrument, with a soft attack
    wave = sum(np.sin(2 * np.pi * f * k * t) / k for k in (1, 2, 3))
    env = np.minimum(1, t * 20) * np.exp(-t * 0.3)
    return wave * env


def chord(notes, secs=2.5):
    return sum(tone(FREQ[n[0]] * (2 if len(n) > 1 else 1), secs) for n in notes) / len(notes)


def make_song(path):
    # C – G – Am – F, a common progression
    parts = [chord(["C", "E", "G"]), chord(["G", "B", "D2"]), chord(["A", "C2", "E2"]), chord(["F", "A", "C2"])]
    sf.write(path, np.concatenate(parts).astype(np.float32), SR)


def test_progression_detected_in_order():
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "song.wav")
        make_song(p)
        res = detect_chroma(p)
    names = [s["chord"] for s in res["chords"] if s["chord"] != "N"]
    assert names == ["C", "G", "Am", "F"], names
    starts = [s["start"] for s in res["chords"] if s["chord"] != "N"]
    for got, want in zip(starts, [0, 2.5, 5, 7.5]):
        assert abs(got - want) < 0.5, starts
    assert res["key"] in ("C", "Am", "F", "G"), res["key"]


def test_labels_and_merging():
    assert normalize_label("C:maj") == "C"
    assert normalize_label("A:min") == "Am"
    assert normalize_label("Bb:7") == "A#7"
    assert normalize_label("D:min7") == "Dm7"
    assert normalize_label("N") == "N"
    segs = [
        {"start": 0, "end": 2, "chord": "C"},
        {"start": 2, "end": 2.2, "chord": "D"},  # blip
        {"start": 2.2, "end": 4, "chord": "C"},
        {"start": 4, "end": 6, "chord": "G"},
    ]
    assert merge_segments(segs) == [{"start": 0, "end": 4, "chord": "C"}, {"start": 4, "end": 6, "chord": "G"}]


if __name__ == "__main__":
    test_progression_detected_in_order()
    test_labels_and_merging()
    print("ok")
