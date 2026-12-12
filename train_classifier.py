"""Train and evaluate the course price-band classifier chronologically."""
import json
import pickle
from pathlib import Path

import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score, roc_curve
from sklearn.preprocessing import StandardScaler

from classifier import FEATURES, ROOT, encode

data = pd.read_csv(ROOT / "data/apartments.csv")
train = data[data.date < "2026-03-03"]
test = data[data.date >= "2026-03-03"]
threshold = float(train.price_egp.median())
locations = sorted({(r.city, r.town, r.locality) for r in train.itertuples()})
categories = {key: sorted(train[key].unique()) for key in ("city", "town", "locality", "furnished")}
model = dict(categories=categories, threshold=threshold, locations=locations)
def design(frame):
    return [encode(row, model) for row in frame.to_dict("records")]

scaler = StandardScaler().fit(train[FEATURES].to_numpy())
model.update(mean=scaler.mean_.tolist(), scale=scaler.scale_.tolist())
estimator = LogisticRegression(max_iter=1000).fit(design(train), train.price_egp > threshold)
model.update(weights=estimator.coef_[0].tolist(), intercept=float(estimator.intercept_[0]))
actual = test.price_egp > threshold
scores = estimator.predict_proba(design(test))[:, 1]
predicted = scores >= .5
fpr, tpr, _ = roc_curve(actual, scores)
report = dict(train=len(train), test=len(test), threshold=threshold,
              accuracy=accuracy_score(actual, predicted), precision=precision_score(actual, predicted),
              recall=recall_score(actual, predicted), f1=f1_score(actual, predicted),
              auc=roc_auc_score(actual, scores), matrix=confusion_matrix(actual, predicted).tolist(),
              roc=[dict(x=float(x), y=float(y)) for x, y in zip(fpr,tpr)])
(ROOT / "model/model.pkl").write_bytes(pickle.dumps(model, protocol=4))
(ROOT / "web/classifier-metrics.json").write_text(json.dumps(report, indent=2) + "\n")
print({key: value for key, value in report.items() if key != "roc"})
