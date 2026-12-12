# دار | Dar

A bilingual apartment marketplace and machine learning course project for completed, cash-sale apartments in supported Cairo and Giza neighborhoods. The interface opens in Arabic. Use English in the navigation to change language.

## Run locally

Use Python 3.12. Inside the extracted project directory run:

```sh
python -m venv .venv
# Linux/macOS
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python server.py
```

Open http://127.0.0.1:3000. All model artifacts, charts and anonymized training columns are included. User listings persist in SQLite across restarts. The environment variable DAR_DATABASE overrides the local database path. A new installation starts with an empty seller marketplace and a separate archive-examples view. Seller identity is self-declared. A withdrawal token is saved in the browser that published the listing. Preserve that browser's local storage to retain withdrawal access. Example images are illustrative. Optional user photos are converted to WebP.

## Academic project outline

1. **Problem.** Predict advertised apartment asking prices in EGP. A second task classifies whether the asking price exceeds the median of the earliest training window. Buyer preferences filter and rank currently published seller listings. Price position uses the regression interval.
2. **Collection and source choice.** March data includes posting dates, payment method and completion status. The February snapshot gives historical local price-per-m² context. Greater Cairo Real Estate Prices provides floor level and construction year, but its documented columns lack posting dates for chronological validation. We selected the two dated snapshots. Both derive from Property Finder and represent one portal.
3. **Preprocessing.** Filter completed cash apartments, parse numeric features, encode missing furnishing explicitly, remove duplicate location/area/rooms/price signatures. Only property attributes are used. Remove shared IDs and matching location-size pairs across snapshots. Compute prior medians only in groups with three or more records. March postings before 20 February do not receive the February prior. Repost detection is approximate. The data has 3,524 cleaned March records. Geographic support requires at least 12 final-training ads per area.
4. **Splits.** Three expanding training windows validate on [20 Feb, 24 Feb), [24 Feb, 28 Feb) and [28 Feb, 2 Mar). Each training set ends before the corresponding validation dates. The selection criterion is unweighted mean fold MAE for regression and mean fold F1 for classification. Pooled out-of-fold scores also appear. Refit on 2,045 records through 1 March. Calibrate on 434 supported-area records from 2 March. Hold out 1,020 supported-area records on 3–4 March. These test dates have also been examined in previous project iterations. Independent future-market generalization remains unverified.
5. **Training.** Compare Ridge and CatBoost for log asking price per m²; multiply by area to recover EGP. Compare Logistic Regression and CatBoostClassifier on a common binary target (EGP 7.1M) with a fixed decision threshold of 0.5. Fitted preprocessing lives inside each linear pipeline. The models use city, town, locality, furnishing, size, bedrooms, bathrooms and the historical local unit-price median.
6. **Evaluation.** The Validation view reports MAE, RMSE, R², accuracy, precision, recall, F1, confusion matrices, ROC curves and AUC. Illustrations include fold MAE and sampled test estimates versus asking prices. Raw computed results are in model/results.json. A separate calibration partition sets the 80% interval from absolute log residuals. An asking price below, inside or above that interval determines its badge. This describes the historical asking-price market. Availability of a published listing and its final transaction price are separate matters.

## Reproduce

```sh
python -m pip install -r requirements-training.txt
python train.py
python plot_results.py
```

To reconstruct the included data from the original downloaded archives first run:
```sh
python prepare.py real-estate-listings.zip egypt-property-finder.zip
```

## Sources and attribution

- [waddahali, Egypt Real Estate Data 2026](https://www.kaggle.com/datasets/waddahali/real-estate-listings), CC BY-NC-SA 4.0. The included apartment subset and archive examples are filtered derivatives and carry the same [license](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- [Mohammed Hassan, Egypt Property Finder Comprehensive Dataset](https://www.kaggle.com/datasets/mohammedhassan1112/egypt-property-finder), CC0 as listed by the publisher. Prior medians are derived from the 19 February 2026 snapshot.
- Cairo font uses the included OFL license. The hero is a generated architectural illustration. Three illustrative interiors are from Unsplash, image identifiers photo-1600210492486-724fe5c67fb0, photo-1600607687939-ce8a6c25118c and photo-1600566753190-17f0baa2a6c3.

## Discussion demo

Select the archive examples to explore listing cards. Publish a listing with consent and your chosen contact details. Switch to seller listings, filter by budget, and expand its details to call the seller or open the same property in the valuation screen. Open Validation to explain fold selection, the regression interval and the classification errors, and print the results.

## Vercel

This deployment uses the Flask entry point in `app.py`. Valuation uses the
original CatBoost regressor exported to Python. The deployment does not need
the training dependencies. Connect a PostgreSQL database using `DATABASE_URL`
(or `POSTGRES_URL`) in the Vercel project environments that need seller listings.
Dar applies `schema.sql` on first use with an advisory lock to serialize setup. Keep the database URL in Vercel environment variables.
Local development with `python server.py` continues to use SQLite. Deploy and
verify the preview before promoting a production deployment.

## Course classifier

Open **Model Info**, **Prediction**, or **About** from the main navigation.
Prediction estimates the probability that an apartment's asking price exceeds
the training median. The existing CatBoost valuation still predicts a price
in EGP, while the existing validation page describes the original experiments.

- Dataset: Dar's cleaned Cairo and Giza apartment listing dataset in
  `data/apartments.csv` (3,524 records). Labels use advertised asking prices.
- Split: listings before 3 March 2026 are training data (2,484), and listings
  on or after that date are test data (1,040). The training median is
  EGP 7,500,000. The positive class is strictly above that median.
- Preprocessing: one-hot encode city, district, neighborhood and furnishing
  using training categories. Standardize area, bedrooms and bathrooms using
  training means and standard deviations. Asking price and date are excluded
  from the input features.
- Model: binary logistic regression with a 0.5 probability threshold. The
  trained weights and preprocessing parameters are saved in
  `model/model.pkl`. The application uses only this bundled pickle.
- Test results: accuracy 86.83%, precision 88.37%, recall 87.91%, F1 88.14%,
  ROC AUC 0.9379. The confusion matrix is `[[394, 67], [70, 509]]`
  (rows actual, columns predicted, positive class last). Chart.js plots
  the ROC curve and the confusion counts using `web/classifier-metrics.json`.
  These scores describe the held-out listings from this dataset.

Run the existing backend and frontend together with Python 3.12:

```sh
python -m pip install -r requirements.txt
python server.py
```

Open http://127.0.0.1:3000. This runs the store using SQLite and serves the
course pages and ML API from the same origin. The Flask/Vercel deployment uses
the PostgreSQL connection described above.

To regenerate the classifier and evaluation:

```sh
python -m pip install -r requirements-training.txt
python train_classifier.py
python package_project.py
```

`POST /api/predict` accepts `city`, `town`, `locality`, `furnished`,
`area_value`, `bedrooms` and `bathrooms` as JSON. Supported selections come
from `GET /api/predict/options`. A successful response includes
`prediction`, `probability_above` and `threshold_egp`. Invalid inputs
return HTTP 400.

### Screenshots

| Page | Screenshot placeholder |
| --- | --- |
| Dar marketplace | Add marketplace screenshot |
| Model Info and charts | Add evaluation screenshot |
| Prediction form and result | Add prediction screenshot |
| About | Add about screenshot |
