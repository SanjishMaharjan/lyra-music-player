import os, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ["CHORD_ENGINE"] = "chroma"
os.environ["CHORD_CACHE"] = tempfile.mkdtemp()
from fastapi.testclient import TestClient  # noqa: E402
from app import app  # noqa: E402
sys.path.insert(0, os.path.dirname(__file__))
from test_detect import make_song  # noqa: E402


def test_analyze_and_cache():
    c = TestClient(app)
    assert c.get("/health").json()["ok"] is True
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "s.wav")
        make_song(p)
        files = {"file": ("s.wav", open(p, "rb"), "audio/wav")}
        r = c.post("/analyze", files=files)
        assert r.status_code == 200, r.text
        body = r.json()
        assert [s["chord"] for s in body["chords"] if s["chord"] != "N"] == ["C", "G", "Am", "F"]
        r2 = c.post("/analyze", files={"file": ("s.wav", open(p, "rb"), "audio/wav")})
        assert r2.json() == body  # cached
    assert c.post("/analyze", files={"file": ("e.mp3", b"", "audio/mpeg")}).status_code == 400


if __name__ == "__main__":
    test_analyze_and_cache()
    print("api ok")
