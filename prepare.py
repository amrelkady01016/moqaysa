"""Prepare the privacy-minimized teaching dataset from the March and February archives."""
import argparse
from pathlib import Path
from zipfile import ZipFile
import json
import numpy as np
import pandas as pd
FEATURES=["city","town","furnished","area_value","bedrooms","bathrooms"]
ROOT=Path(__file__).resolve().parent
def load(archive):
    columns = FEATURES + [
        "category", "property_type", "price_currency", "completion_status",
        "payment_method", "area_unit", "price_egp", "listed_date", "location_full",
    ]
    with ZipFile(archive) as bundle, bundle.open("propertyfinder.csv") as file:
        data = pd.read_csv(file, usecols=columns, low_memory=False)
    mask = (
        data.category.eq("buy") & data.property_type.eq("Apartment")
        & data.city.isin(["Cairo", "Giza"]) & data.price_currency.eq("EGP")
        & data.completion_status.eq("completed") & data.payment_method.eq("cash")
        & data.area_unit.eq("sqm")
    )
    data = data.loc[mask].copy()
    for key in FEATURES[3:] + ["price_egp"]:
        data[key] = pd.to_numeric(data[key], errors="coerce")
    data["date"] = pd.to_datetime(data.listed_date.str[:10], errors="coerce")
    data = data.dropna(subset=["date", "city", "town"] + FEATURES[3:] + ["price_egp"])
    data = data.loc[
        data.area_value.between(20, 700) & data.bedrooms.between(0, 10)
        & data.bathrooms.between(0, 10) & data.price_egp.gt(0)
    ].copy()
    data["furnished"] = data.furnished.where(data.furnished.isin(["YES", "NO", "PARTLY"]), "UNKNOWN")
    # Use a conservative property signature across agents and titles. Retain the earliest observation.
    data["location_key"] = data.location_full.fillna(data.town).str.lower().str.strip()
    return data.sort_values("date", kind="stable").drop_duplicates(
        ["location_key", "area_value", "bedrooms", "bathrooms", "price_egp"]
    )

def prepare(march,february):
    current = load(march)
    # The full location is available from the published listing before the price is estimated.
    current["locality"] = current.location_full.fillna(current.town).str.split(",").str[0].str.strip()
    with ZipFile(february) as z:
        old = pd.read_csv(z.open("processed/buy.csv"), low_memory=False)
    with ZipFile(march) as z:
        ids = pd.read_csv(z.open("propertyfinder.csv"), usecols=["internal_id"]).internal_id
    old = old.loc[(old.property_type=="Apartment") & (old.currency=="EGP") &
                  (old.price_type=="sale_price") & old.location.str.contains(r", (?:Cairo|Giza)$", na=False,regex=True) &
                  ~old.id.isin(pd.to_numeric(ids,errors="coerce"))].copy()
    for k in ["size","price"]:
        old[k]=pd.to_numeric(old[k],errors="coerce")
    old = old.loc[old["size"].between(20,700) & old.price.gt(0)].copy()
    old["location_key"]=old.location.str.strip().str.lower()
    # Remove even repriced listings with the same full location and size across sources.
    occupied=set(zip(current.location_key,current.area_value))
    old=old.loc[[(k,s) not in occupied for k,s in zip(old.location_key,old["size"])]]
    old=old.drop_duplicates(["location_key","size","price"])
    old["unit"]=old.price/old["size"]
    local=old.location.str.split(",").str[0].str.strip()
    old["key"]=old.location.str.split(",").str[-2].str.strip()+"|"+local
    summaries=old.groupby("key").unit.agg(["median","size"])
    prior=summaries.loc[summaries["size"]>=3,"median"].to_dict()
    current["prior"]=current.apply(lambda r:prior.get(r.town+"|"+r.locality,np.nan),axis=1)
    current.loc[current.date < "2026-02-20","prior"]=np.nan

    current[FEATURES+["date","locality","prior","price_egp"]].to_csv(ROOT/"data/apartments.csv",index=False)
    (ROOT/"data/priors.json").write_text(json.dumps(prior))
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("march");parser.add_argument("february")
    args=parser.parse_args()
    prepare(args.march,args.february)
