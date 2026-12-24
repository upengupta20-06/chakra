"""Start the API: python backend/run_backend.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import uvicorn  # noqa: E402

from app.config import settings  # noqa: E402

if __name__ == "__main__":
    print(f"Chakra API on http://{settings.BACKEND_HOST}:{settings.BACKEND_PORT}  (docs at /docs)")
    uvicorn.run("app.main:app", host=settings.BACKEND_HOST, port=settings.BACKEND_PORT)
