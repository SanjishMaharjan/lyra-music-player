# Lyra chord server

Listens to a song and returns its chords over time, so Lyra can show guitar chords in sync with the music.

```
POST /analyze   (multipart, field "file")  →  {"engine": "btc", "key": "G", "chords": [{"start": 0.0, "end": 1.95, "chord": "G"}, ...]}
GET  /health
```

Results are cached by file hash, so each song is analysed once.

## Engines

| Engine | Accuracy | Install size | Notes |
| --- | --- | --- | --- |
| `btc` | Best | ~1 GB (PyTorch) | [BTC](https://huggingface.co/puar-playground/btc-chord), downloaded on first use |
| `chroma` | Good on clear guitar/piano songs | ~150 MB | Music-theory templates + smoothing; no model download |

`CHORD_ENGINE=auto` (default) uses BTC when it's installed and falls back to chroma.

## Run on your laptop

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # or requirements-btc.txt for BTC
uvicorn app:app --host 0.0.0.0 --port 8000
```

In Lyra: **Settings → Chords → Server address** → `http://<your laptop's IP>:8000` (find it with `hostname -I`). Phone and laptop must be on the same Wi-Fi.

## Host it for free (works anywhere)

Hugging Face Spaces runs Docker apps on a free CPU:

1. Create a Space → **Docker** → blank.
2. Upload `Dockerfile`, `app.py`, `detect.py`, `requirements*.txt`.
3. Optional: in the Space settings add a secret `LYRA_TOKEN` and put the same token in Lyra's settings.
4. Use the Space URL (`https://<you>-<space>.hf.space`) as the server address.

Build with BTC: `docker build --build-arg ENGINE=btc -t lyra-chords .`

## Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHORD_ENGINE` | `auto` | `auto`, `btc` or `chroma` |
| `LYRA_TOKEN` | unset | If set, requests must send header `X-Lyra-Token` |
| `MAX_UPLOAD_MB` | `40` | Largest file accepted |
| `CHORD_CACHE` | `./.cache` | Where results are stored |

## Tests

```bash
pip install pytest httpx
python -m pytest -q tests
```
