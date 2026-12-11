import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
ROOT=Path(__file__).resolve().parent
r=json.loads((ROOT/"model/results.json").read_text())
for name in ["roc","scatter","folds"]:
    fig,ax=plt.subplots(figsize=(5,3),layout="constrained")
    if name=="roc":
        x,y=zip(*r["roc"]);ax.plot(x,y,color="#115a58",label=f"Test AUC {r['clfMetrics']['AUC']:.3f}");ax.plot([0,1],[0,1],"--",color="gray");xf,yf=zip(*r["cv"]["roc"]);ax.plot(xf,yf,color="#be8b54",label=f"CV AUC {r['cv']['classification']['AUC']:.3f}");ax.legend();ax.set(xlabel="False positive rate",ylabel="True positive rate")
    elif name=="scatter":
        x,y=np.array(r["scatter"]).T/1e6;cap=max(max(x),max(y));ax.scatter(x,y,s=13,color="#115a58",alpha=.58);ax.plot([0,cap],[0,cap],"--",color="gray");ax.set(xlabel="Actual asking price (million EGP)",ylabel="Estimate (million EGP)")
    else:
        for model,color in [("Ridge","#be8b54"),("CatBoostRegressor","#115a58")]:
            ax.plot([1,2,3],[f["metrics"][model]["MAE"]/1e6 for f in r["folds"]],marker="o",color=color,label=model)
        ax.set(xlabel="Forward validation fold",ylabel="MAE (million EGP)",xticks=[1,2,3]);ax.legend()
    ax.grid(alpha=.15);ax.spines[["top","right"]].set_visible(False);fig.savefig(ROOT/f"web/{name}.png",dpi=140);plt.close(fig)
