"""Lyra chord server.

POST /analyze   multipart form with an audio file in "file"  →  {"engine","key","chords":[{start,end,chord}]}
GET  /health    →  {"ok": true, "engine": "..."}

Results are cached by the file's SHA-256, so the same song is only analysed once.
Run:  uvicorn app:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from detect import detect

MAX_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "40")) * 1024 * 1024
CACHE = Path(os.environ.get("CHORD_CACHE", Path(__file__).parent / ".cache"))
CACHE.mkdir(parents=True, exist_ok=True)
TOKEN = os.environ.get("LYRA_TOKEN")  # optional shared secret, sent by the app as "X-Lyra-Token"

app = FastAPI(title="Lyra chord server", version="1.0")


@app.get("/health")
def health():
    return {"ok": True, "engine": os.environ.get("CHORD_ENGINE", "auto")}


@app.post("/analyze")
async def analyze(file: UploadFile = File(...), x_lyra_token: str | None = Header(default=None)):
    if TOKEN and x_lyra_token != TOKEN:
        raise HTTPException(401, "Wrong or missing token")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"File is larger than {MAX_BYTES // (1024 * 1024)} MB")
    if not data:
        raise HTTPException(400, "Empty file")

    digest = hashlib.sha256(data).hexdigest()
    cached = CACHE / f"{digest}.json"
    if cached.exists():
        return json.loads(cached.read_text())

    suffix = Path(file.filename or "song.mp3").suffix or ".mp3"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        path = tmp.name
    try:
        result = await run_in_threadpool(detect, path)
    except Exception as e:
        raise HTTPException(422, f"Couldn't analyse this file: {type(e).__name__}") from e
    finally:
        os.unlink(path)

    result["sha256"] = digest
    cached.write_text(json.dumps(result))
    return result
