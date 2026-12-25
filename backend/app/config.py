import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")


def _path(name: str, default: Path) -> Path:
    value = os.getenv(name, "").strip()
    if not value:
        return default
    p = Path(value)
    return p if p.is_absolute() else ROOT / p


class Settings:
    def __init__(self) -> None:
        self.BACKEND_HOST = os.getenv("BACKEND_HOST", "127.0.0.1")
        self.BACKEND_PORT = int(os.getenv("BACKEND_PORT", "8000"))
        self.CORS_ORIGINS = [
            o.strip() for o in os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",") if o.strip()
        ]
        self.DATA_ROOT = _path("DATA_ROOT", ROOT / "data" / "demo")
        self.H5_PATH = _path("CYCLONE_H5_PATH", self.DATA_ROOT / "Cyclone_Images.h5")
        self.METADATA_PATH = _path("CYCLONE_METADATA_PATH", self.DATA_ROOT / "cyclone_metadata.csv")
        # "physical" asserts that an archive without unit metadata holds K / K / reflectance / mm/h
        self.ARCHIVE_UNITS = os.getenv("ARCHIVE_UNITS", "").strip().lower()
        self.MODEL_PATH = _path("MODEL_PATH", ROOT / "models")
        # The detector, path model and test results stay available when MODEL_PATH is a legacy file
        self.MODEL_DIR = self.MODEL_PATH if self.MODEL_PATH.is_dir() else ROOT / "models"
        self.TRAIN_Y_PATH = _path("TRAIN_Y_PATH", self.DATA_ROOT / "y_train.npy")
        noaa = os.getenv("NOAA_DATA_PATH", "").strip()
        self.NOAA_DATA_PATH = Path(noaa) if noaa else None


settings = Settings()
