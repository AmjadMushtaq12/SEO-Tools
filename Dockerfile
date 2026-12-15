FROM python:3.12-slim

WORKDIR /app
COPY server.py ./
COPY backend/ ./backend/
COPY frontend/ ./frontend/

RUN useradd --create-home --uid 10001 appuser
USER appuser

ENV HOST=0.0.0.0 PORT=8000 PYTHONUNBUFFERED=1
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:'+__import__('os').environ.get('PORT','8000')+'/api/health', timeout=4)"

CMD ["python3", "server.py"]
