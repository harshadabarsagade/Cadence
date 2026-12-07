"""Train and compare priority prediction models on synthetic task data."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from app.ml.generate_data import (
    PRIORITIES,
    compute_rule_priority,
    generate_synthetic_dataset,
)

logger = logging.getLogger(__name__)

MODEL_VERSION = "1.0.0"
ARTIFACTS_DIR = Path(__file__).parent / "artifacts"
MODEL_PATH = ARTIFACTS_DIR / "model.joblib"
METRICS_PATH = ARTIFACTS_DIR / "metrics.json"

NUMERIC_FEATURES = ["days_to_due", "overdue", "importance", "estimate", "goal_linked"]
CATEGORICAL_FEATURES = ["category", "effort"]
TEXT_FEATURE = "title"


def _build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore"),
                CATEGORICAL_FEATURES,
            ),
            (
                "title_tfidf",
                TfidfVectorizer(max_features=150, ngram_range=(1, 2)),
                TEXT_FEATURE,
            ),
        ]
    )


def _evaluate_predictions(
    y_true: pd.Series, y_pred: list[str] | Any
) -> dict[str, float]:
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "macro_f1": round(float(f1_score(y_true, y_pred, average="macro")), 4),
    }


def train_and_save(
    artifacts_dir: Path = ARTIFACTS_DIR,
    n_rows: int = 3000,
    seed: int = 42,
    noise_rate: float = 0.10,
) -> dict[str, Any]:
    """Train candidate models on synthetic data, compare against rules baseline, and save the best."""
    artifacts_dir.mkdir(parents=True, exist_ok=True)
    df = generate_synthetic_dataset(n_rows=n_rows, seed=seed, noise_rate=noise_rate)

    feature_cols = [*NUMERIC_FEATURES, *CATEGORICAL_FEATURES, TEXT_FEATURE]
    x_data = df[feature_cols]
    y_data = df["priority"]

    x_train, x_test, y_train, y_test = train_test_split(
        x_data,
        y_data,
        test_size=0.20,
        stratify=y_data,
        random_state=seed,
    )

    # 1. Rules baseline on test split
    baseline_preds = [
        compute_rule_priority(
            days_to_due=float(row.days_to_due),
            overdue=int(row.overdue),
            importance=int(row.importance),
            category=str(row.category),
            goal_linked=int(row.goal_linked),
            title=str(row.title),
        )
        for row in x_test.itertuples(index=False)
    ]
    baseline_metrics = _evaluate_predictions(y_test, baseline_preds)

    # 2. Logistic Regression
    lr_pipeline = Pipeline(
        [
            ("preprocessor", _build_preprocessor()),
            (
                "classifier",
                LogisticRegression(max_iter=1000, random_state=seed),
            ),
        ]
    )
    lr_pipeline.fit(x_train, y_train)
    lr_preds = lr_pipeline.predict(x_test)
    lr_metrics = _evaluate_predictions(y_test, lr_preds)

    # 3. Random Forest
    rf_pipeline = Pipeline(
        [
            ("preprocessor", _build_preprocessor()),
            (
                "classifier",
                RandomForestClassifier(n_estimators=150, random_state=seed),
            ),
        ]
    )
    rf_pipeline.fit(x_train, y_train)
    rf_preds = rf_pipeline.predict(x_test)
    rf_metrics = _evaluate_predictions(y_test, rf_preds)

    candidates: list[tuple[str, Pipeline, dict[str, float]]] = [
        ("logistic_regression", lr_pipeline, lr_metrics),
        ("random_forest", rf_pipeline, rf_metrics),
    ]
    best_name, best_pipeline, _ = max(
        candidates,
        key=lambda item: (item[2]["macro_f1"], item[2]["accuracy"]),
    )

    model_bundle = {
        "pipeline": best_pipeline,
        "version": MODEL_VERSION,
        "model_name": best_name,
        "classes": list(PRIORITIES),
        "feature_columns": feature_cols,
    }
    model_path = artifacts_dir / "model.joblib"
    joblib.dump(model_bundle, model_path)

    metrics_payload: dict[str, Any] = {
        "version": MODEL_VERSION,
        "trained_at": datetime.now(UTC).isoformat(),
        "best_model": best_name,
        "dataset": {
            "rows": n_rows,
            "train_rows": len(x_train),
            "test_rows": len(x_test),
            "seed": seed,
            "noise_rate": noise_rate,
            "split": "80/20 stratified",
        },
        "synthetic_data_note": (
            "Metrics are evaluated on a 20% stratified holdout of 3,000 seeded "
            "synthetic tasks with 10% label noise, not real-world user outcomes."
        ),
        "models": {
            "rules_baseline": baseline_metrics,
            "logistic_regression": lr_metrics,
            "random_forest": rf_metrics,
        },
    }
    metrics_path = artifacts_dir / "metrics.json"
    metrics_path.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    logger.info(
        "Trained priority model v%s (best=%s, macro_f1=%.4f, accuracy=%.4f)",
        MODEL_VERSION,
        best_name,
        metrics_payload["models"][best_name]["macro_f1"],
        metrics_payload["models"][best_name]["accuracy"],
    )
    return metrics_payload


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    train_and_save()
