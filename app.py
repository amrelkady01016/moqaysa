"""Vercel entry point for Dar's existing UI and trained model."""
import hashlib
import json
import os
from functools import lru_cache
from pathlib import Path

import psycopg
from flask import Flask, abort, jsonify, request
from PIL import Image

from classifier import options, predict
from server import REPORT, estimate, publish, textfield

app = Flask(__name__, static_folder="web", static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 4_300_000


@lru_cache(maxsize=1)
def initialize_storage(database_url):
    schema = Path(__file__).with_name("schema.sql").read_text()
    with psycopg.connect(database_url, connect_timeout=5) as db:
        # Serialize the first migration across all Vercel function instances.
        db.execute("SELECT pg_advisory_xact_lock(201094531, 1)")
        db.execute(schema)


def connect():
    database_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    if not database_url:
        abort(503)
    initialize_storage(database_url)
    return psycopg.connect(database_url, connect_timeout=5)


def create_listing(owner, row, photo):
    with connect() as db:
        return db.execute(
            "INSERT INTO dar_listings (owner, payload, photo) VALUES (%s, %s, %s) RETURNING id",
            (owner, json.dumps(row), photo),
        ).fetchone()[0]


@app.get("/")
def home():
    return app.send_static_file("index.html")


@app.after_request
def prevent_api_caching(response):
    if request.path.startswith(("/api/", "/photo/")):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.errorhandler(503)
@app.errorhandler(psycopg.Error)
def database_unavailable(error):
    return jsonify(error="listing storage unavailable"), 503


@app.errorhandler(400)
@app.errorhandler(415)
@app.errorhandler(413)
def invalid_request(error):
    return jsonify(error="invalid input"), error.code


def body():
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    return data


@app.get("/api/report")
def report():
    return jsonify(REPORT)


@app.post("/api/estimate")
def estimate_price():
    try:
        return jsonify(estimate(body())[1])
    except (TypeError, ValueError, KeyError):
        abort(400)


@app.get("/api/listings")
def list_apartments():
    with connect() as db:
        rows = db.execute("SELECT id, payload FROM dar_listings ORDER BY id DESC").fetchall()
    return jsonify([dict(row, id=listing_id) for listing_id, row in rows])


@app.post("/api/listings")
def publish_apartment():
    try:
        return jsonify(publish(body(), save=create_listing)), 201
    except (TypeError, ValueError, KeyError, OSError, Image.DecompressionBombError):
        abort(400)


@app.post("/api/remove")
def remove_listing():
    data = body()
    listing_id = data.get("id")
    if type(listing_id) is not int or not 1 <= listing_id <= 2**63 - 1:
        abort(400)
    try:
        owner = hashlib.sha256(textfield(data, "token", 100).encode()).hexdigest()
    except ValueError:
        abort(400)
    with connect() as db:
        removed = db.execute(
            "DELETE FROM dar_listings WHERE id = %s AND owner = %s", (listing_id, owner)
        ).rowcount == 1
    return jsonify(removed=removed), 200 if removed else 403


@app.get("/photo/<int:listing_id>")
def photo(listing_id):
    if not 1 <= listing_id <= 2**63 - 1:
        abort(404)
    with connect() as db:
        row = db.execute("SELECT photo FROM dar_listings WHERE id = %s", (listing_id,)).fetchone()
    if not row or row[0] is None:
        abort(404)
    return app.response_class(row[0], mimetype="image/webp")

@app.get("/api/predict/options")
def classifier_options():
    return jsonify(options())


@app.post("/api/predict")
def classify_price():
    try:
        return jsonify(predict(body()))
    except ValueError as error:
        return jsonify(error=str(error)), 400
