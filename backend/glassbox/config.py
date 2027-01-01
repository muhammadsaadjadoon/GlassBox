"""Paths and limits."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
STORAGE = Path(os.getenv("GLASSBOX_STORAGE", BACKEND / "storage"))
SAMPLES = BACKEND / "samples"
CASE_STUDY_FILE = BACKEND / "glassbox" / "case_study" / "results.json"
FRONTEND_DIST = ROOT / "frontend" / "dist"

MAX_UPLOAD_MB = int(os.getenv("GLASSBOX_MAX_UPLOAD_MB", "100"))
MAX_COLUMNS = 100
TRAIN_ROWS = 40_000
TEST_ROWS = 15_000
SHAP_ROWS = 2_000
SESSION_DAYS = 14
GUEST_DAYS = 3
SECURE_COOKIE = os.getenv("GLASSBOX_SECURE_COOKIE", "0") == "1"  # set to 1 behind HTTPS
SEED = 42
