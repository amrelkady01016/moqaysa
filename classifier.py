"""Serve the trained logistic model and its fitted preprocessing."""
import math
import pickle
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FEATURES = ["area_value", "bedrooms", "bathrooms"]


@lru_cache(maxsize=1)
def load_model():
    # Load only the artifact shipped with this application.
    with (ROOT / "model/model.pkl").open("rb") as source:
        return pickle.load(source)


def encode(row, model):
    numeric = [(row[key] - center) / scale
               for key, center, scale in zip(FEATURES, model["mean"], model["scale"])]
    return numeric + [int(row[key] == category)
                      for key, values in model["categories"].items() for category in values]


def predict(row):
    model = load_model()
    location = tuple(row.get(key) for key in ("city", "town", "locality"))
    if location not in model["locations"] or row.get("furnished") not in model["categories"]["furnished"]:
        raise ValueError("Unsupported location or furnishing")
    for key, low, high in zip(FEATURES, (20, 0, 0), (700, 10, 10)):
        value = row.get(key)
        if type(value) not in (int, float) or not low <= value <= high or (key != "area_value" and value % 1):
            raise ValueError(f"Invalid {key}")
    logit = model["intercept"] + sum(w * x for w, x in zip(model["weights"], encode(row, model)))
    probability = (1 / (1 + math.exp(-logit))) if logit >= 0 else (math.exp(logit) / (1 + math.exp(logit)))
    return {"prediction": "above_threshold" if probability >= .5 else "at_or_below_threshold",
            "probability_above": probability, "threshold_egp": model["threshold"]}


def options():
    model = load_model()
    menu = {}
    for city, town, locality in model["locations"]:
        menu.setdefault(city, {}).setdefault(town, []).append(locality)
    return {"locations": menu, "furnished": model["categories"]["furnished"]}
