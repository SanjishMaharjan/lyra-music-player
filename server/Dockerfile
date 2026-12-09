FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ARG ENGINE=chroma
COPY requirements*.txt ./
RUN if [ "$ENGINE" = "btc" ]; then pip install --no-cache-dir -r requirements-btc.txt; else pip install --no-cache-dir -r requirements.txt; fi
COPY detect.py app.py ./
ENV CHORD_ENGINE=auto PORT=7860
EXPOSE 7860
CMD uvicorn app:app --host 0.0.0.0 --port ${PORT}
