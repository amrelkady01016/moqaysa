"""Time-ordered model comparison, calibration, evaluation, and final artifacts."""
import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, CatBoostRegressor
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import Ridge, LogisticRegression
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix, roc_curve, roc_auc_score, r2_score

ROOT=Path(__file__).resolve().parent
CATS=["city","town","locality","furnished"]
NUM=["area_value","bedrooms","bathrooms","prior"]
X=CATS+NUM
BOUNDARIES=["2026-02-20","2026-02-24","2026-02-28","2026-03-02"]

def learner(name):
    if name.startswith("CatBoost"):
        options=dict(iterations=650,depth=6,learning_rate=.05,random_seed=42,thread_count=4,verbose=False,allow_writing_files=False,cat_features=CATS)
        return CatBoostRegressor(**options) if name.endswith("Regressor") else CatBoostClassifier(**options)
    preprocess=ColumnTransformer([("categorical",OneHotEncoder(handle_unknown="ignore"),CATS),
                                  ("numeric",make_pipeline(SimpleImputer(strategy="median"),StandardScaler()),NUM)])
    return make_pipeline(preprocess,Ridge(alpha=8) if name=="Ridge" else LogisticRegression(max_iter=500))

def evaluation(name, training, test, threshold):
    m=learner(name)
    if name in ["Ridge","CatBoostRegressor"]:
        m.fit(training[X],np.log(training.price_egp/training.area_value))
        prediction=test.area_value.to_numpy()*np.exp(m.predict(test[X]))
        error=prediction-test.price_egp.to_numpy()
        return m, {"MAE":float(abs(error).mean()),"RMSE":float(np.sqrt((error**2).mean())),"R²":r2_score(test.price_egp,prediction)},prediction
    m.fit(training[X],training.price_egp>threshold)
    score=m.predict_proba(test[X])[:,1]
    y=test.price_egp>threshold
    labels=score>=.5
    return m,{"Accuracy":accuracy_score(y,labels),"Precision":precision_score(y,labels),"Recall":recall_score(y,labels),"F1":f1_score(y,labels),"AUC":roc_auc_score(y,score)},score

def train():
    d=pd.read_csv(ROOT/"data/apartments.csv")
    tr=d[d.date<BOUNDARIES[-1]]
    areas=tr.groupby(["city","town"]).size()
    eligible=set(areas[areas>=12].index)
    supported=d.loc[[(c,t) in eligible for c,t in zip(d.city,d.town)]]
    cal=supported[supported.date=="2026-03-02"]
    test=supported[supported.date>="2026-03-03"]
    # A single definition frozen from the earliest training window applies to every fold.
    threshold=float(d.loc[d.date<BOUNDARIES[0],"price_egp"].median())
    folds=[]
    held={}
    names=["Ridge","CatBoostRegressor","LogisticRegression","CatBoostClassifier"]
    for start,end in zip(BOUNDARIES,BOUNDARIES[1:]):
        a=tr[tr.date<start]; b=tr[(tr.date>=start)&(tr.date<end)]
        scores={}
        for name in names:
            _,scores[name],prediction=evaluation(name,a,b,threshold)
            held.setdefault(name,[]).append((b.price_egp.to_numpy(),prediction))
        folds.append({"start":start,"endExclusive":end,"train":len(a),"validation":len(b),
                      "metrics":scores})
    reg=min(names[:2],key=lambda n:np.mean([f["metrics"][n]["MAE"] for f in folds]))
    clf=max(names[2:],key=lambda n:np.mean([f["metrics"][n]["F1"] for f in folds]))
    model,reg_metrics,pred=evaluation(reg,tr,test,threshold)
    tier_model,clf_metrics,scores=evaluation(clf,tr,test,threshold)
    joblib.dump(tier_model,ROOT/"model/tier.joblib")
    val_prices=np.concatenate([pair[0] for pair in held[clf]])
    val_actual=val_prices>threshold
    val_scores=np.concatenate([pair[1] for pair in held[clf]])
    val_labels=val_scores>=.5
    vf,vt,_=roc_curve(val_actual,val_scores)
    valid={"Accuracy":accuracy_score(val_actual,val_labels),"Precision":precision_score(val_actual,val_labels),
           "Recall":recall_score(val_actual,val_labels),"F1":f1_score(val_actual,val_labels),"AUC":roc_auc_score(val_actual,val_scores)}
    val_pred=np.concatenate([pair[1] for pair in held[reg]])
    delta=val_pred-val_prices
    cv={"count":len(val_actual),"classification":valid,"matrix":confusion_matrix(val_actual,val_labels).tolist(),
        "roc":list(zip(vf,vt)),"regression":{"MAE":float(abs(delta).mean()),"RMSE":float(np.sqrt((delta**2).mean())),"R²":r2_score(val_prices,val_pred)}}
    y=test.price_egp>threshold
    fpr,tpr,_=roc_curve(y,scores)
    residual=np.sort(abs(np.log(cal.price_egp/cal.area_value)-model.predict(cal[X])))
    radius=float(residual[int(np.ceil(.8*(len(cal)+1)))-1])
    joblib.dump(model,ROOT/"model/price.joblib")
    menu={}
    for (city,town),group in tr.groupby(["city","town"]):
        if (city,town) in eligible: menu.setdefault(city,{})[town]=sorted(set(group.locality))
    report=dict(cv=cv,reg=reg,clf=clf,regMetrics=reg_metrics,clfMetrics=clf_metrics,threshold=threshold,folds=folds,menu=menu,
                training=len(tr),calibration=len(cal),test=len(test),radius=radius,
                coverage=float((abs(np.log(test.price_egp/pred))<=radius).mean()),
                matrix=confusion_matrix(y,scores>=.5).tolist(),roc=list(zip(fpr,tpr)),
                scatter=list(zip(test.price_egp.iloc[::5],pred[::5])))
    (ROOT/"model/results.json").write_text(json.dumps(report))
    print(reg,reg_metrics,clf,clf_metrics)
if __name__=="__main__":train()
