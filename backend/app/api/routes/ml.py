from typing import Any

from fastapi import APIRouter

from app.ml.predictor import get_model_info

router = APIRouter(prefix="/ml", tags=["ml"])


@router.get("/model-info")
def read_model_info() -> dict[str, Any]:
    """
    Return priority model version, evaluation metrics, and synthetic data note.
    """
    return get_model_info()
