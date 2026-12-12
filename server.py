"""Run Dar's classroom marketplace. SQLite stores user-published listings."""
import argparse
import base64
import hashlib
import io
import json
import math
import os
import re
import secrets
import sqlite3
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps, UnidentifiedImageError
from classifier import options, predict
from dar_price_model import apply_catboost_model

ROOT = Path(__file__).resolve().parent

REPORT=json.loads((ROOT/"model/results.json").read_text())
PRIOR=json.loads((ROOT/"data/priors.json").read_text())
DATABASE=Path(os.environ.get("DAR_DATABASE",ROOT/"listings.sqlite3"))

def init():
    with sqlite3.connect(DATABASE) as db:
        db.execute("CREATE TABLE IF NOT EXISTS listings (id INTEGER PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL, photo BLOB)")

def create_listing(owner, row, photo):
    with sqlite3.connect(DATABASE) as db:
        cursor = db.execute("INSERT INTO listings(owner,payload,photo) VALUES(?,?,?)",
                            (owner, json.dumps(row), photo))
        return cursor.lastrowid

def number(value, low, high, integral=False):
    if type(value) not in (int,float) or not low<=value<=high or (integral and value!=int(value)):
        raise ValueError("number")
    return value

def estimate(data):
    city,town,locality=(data.get(k) for k in ("city","town","locality"))
    if locality not in REPORT["menu"].get(city,{}).get(town,[]): raise ValueError("location")
    furniture=data.get("furnished")
    if furniture not in ["YES","NO","PARTLY","UNKNOWN"]: raise ValueError("furnishing")
    row=dict(city=city,town=town,locality=locality,furnished=furniture,area_value=number(data.get("area_value"),20,700),
             bedrooms=number(data.get("bedrooms"),0,10,True),bathrooms=number(data.get("bathrooms"),0,10,True))
    prior = PRIOR.get(town + "|" + locality, float("nan"))
    numeric = [row["area_value"], row["bedrooms"], row["bathrooms"], prior]
    categories = [city, town, locality, furniture]
    price = math.exp(apply_catboost_model(numeric, categories)) * row["area_value"]
    return row,dict(price=round(price),low=round(price*math.exp(-REPORT["radius"])),high=round(price*math.exp(REPORT["radius"])))

def textfield(data,key,limit):
    value=data.get(key,"")
    if not isinstance(value,str) or not 1<=len(value.strip())<=limit: raise ValueError(key)
    return value.strip()

def photo_bytes(encoded):
    if not encoded:return None
    raw=base64.b64decode(encoded,validate=True)
    with Image.open(io.BytesIO(raw)) as im:
        if im.format not in ["JPEG","PNG","WEBP"] or im.width*im.height>16_000_000:raise ValueError("photo")
        im=ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((1100,850))
        buf=io.BytesIO();im.save(buf,"WEBP",quality=80)
        return buf.getvalue()

def publish(data, save=create_listing):
    row,valuation=estimate(data)
    row.update(title=textfield(data,"title",110),seller=textfield(data,"seller",60),
               asking=number(data.get("asking"),1,1_000_000_000,True),valuation=valuation,date=str(date.today()))
    phone=textfield(data,"phone",24)
    if not re.fullmatch(r"(?:\+20|0)1[0125][0-9]{8}",phone):raise ValueError("phone")
    if data.get("consent") is not True: raise ValueError("consent")
    row["phone"]=phone
    photo=photo_bytes(data.get("photo"))
    row["hasPhoto"]=bool(photo)
    token=secrets.token_urlsafe(32)
    listing_id = save(hashlib.sha256(token.encode()).hexdigest(), row, photo)
    return {"id": listing_id, "token": token}

class Handler(SimpleHTTPRequestHandler):
    def json(self,data,status=200):
        body=json.dumps(data,allow_nan=False).encode()
        self.send_response(status);self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(body)
    def do_GET(self):
        path=urlsplit(self.path).path
        if path=="/api/predict/options":self.json(options());return
        if path=="/api/report":self.json(REPORT);return
        if path=="/api/listings":
            with sqlite3.connect(DATABASE) as db:
                self.json([dict(json.loads(payload),id=i) for i,payload in db.execute("SELECT id,payload FROM listings ORDER BY id DESC")])
            return
        m=re.fullmatch(r"/photo/(\d+)",path)
        if m:
            with sqlite3.connect(DATABASE) as db:
                found=db.execute("SELECT photo FROM listings WHERE id=?",(m[1],)).fetchone()
            if not found or not found[0]:self.send_error(404);return
            self.send_response(200);self.send_header("Content-Type","image/webp");self.end_headers();self.wfile.write(found[0]);return
        super().do_GET()
    def do_POST(self):
        try:
            size=int(self.headers.get("Content-Length",0))
            if not 0<size<=4_300_000:raise ValueError("size")
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):raise ValueError("body")
            if self.path=="/api/estimate":self.json(estimate(data)[1])
            elif self.path=="/api/predict":self.json(predict(data))
            elif self.path=="/api/listings":self.json(publish(data),201)
            elif self.path=="/api/remove":
                key=hashlib.sha256(textfield(data,"token",100).encode()).hexdigest()
                with sqlite3.connect(DATABASE) as db:
                    n=db.execute("DELETE FROM listings WHERE id=? AND owner=?",(data.get("id"),key)).rowcount
                self.json({"removed":bool(n)},200 if n else 403)
            else:self.send_error(404)
        except (TypeError,ValueError,KeyError,OSError,Image.DecompressionBombError):self.json({"error":"invalid input"},400)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--host",default="127.0.0.1");parser.add_argument("--port",type=int,default=3000)
    args=parser.parse_args();init()
    if not (ROOT/"web/dar.zip").exists():
        from package_project import package
        package()
    ThreadingHTTPServer((args.host,args.port),partial(Handler,directory=str(ROOT/"web"))).serve_forever()
