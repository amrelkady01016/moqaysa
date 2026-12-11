"use strict";
const $=id=>document.getElementById(id);
let ar=localStorage.getItem("darLang")!=="en", report, listings=[], samples=[], latest, mode="active", ready=false, listingsAvailable=true;
const tr=(a,e)=>ar?a:e;
const n=(v,d=0)=>Number(v).toLocaleString(ar?"ar-EG":"en-GB",{maximumFractionDigits:d});
const money=v=>n(v)+" "+tr("ج.م.","EGP");
const pct=v=>n(v*100,2)+"%";
const towns={"Cairo":"القاهرة","Giza":"الجيزة","El Nozha":"النزهة","Hay El Maadi":"المعادي","Heliopolis - Masr El Gedida":"مصر الجديدة","Madinaty":"مدينتي","Mokattam":"المقطم","Mostakbal City - Future City":"مدينة المستقبل","Nasr City":"مدينة نصر","New Cairo City":"القاهرة الجديدة","Shorouk City":"الشروق","Zamalek":"الزمالك","6 October City":"السادس من أكتوبر","Dokki":"الدقي","Hadayek El Ahram":"حدائق الأهرام","Mohandessin":"المهندسين","Sheikh Zayed City":"الشيخ زايد"};
const areaName=v=>ar?(towns[v]||v):v;
const furniture=v=>({YES:tr("مفروش","Furnished"),NO:tr("بدون فرش","Unfurnished"),PARTLY:tr("فرش جزئي","Partly furnished"),UNKNOWN:tr("غير محدد","Unspecified")})[v];
function node(tag,txt,cls){const el=document.createElement(tag);if(txt!=null)el.textContent=txt;if(cls)el.className=cls;return el}
function options(id,items){
 const el=$(id), old=el.value;el.replaceChildren(...items.map(([v,label])=>new Option(label,v)));
 if(items.some(([v])=>v===old))el.value=old;
}
async function api(url,data){
 const response=await fetch(url,data?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{cache:"no-store"});
 if(!response.ok)throw Error(response.status);
 return response.json();
}
function locations(prefix){
 const city=$(prefix+"city").value;
 options(prefix+"town",Object.keys(report.menu[city]).map(t=>[t,areaName(t)]));
 neighborhoods(prefix);
}
function neighborhoods(prefix){
 const names=report.menu[$(prefix+"city").value][$(prefix+"town").value];
 options(prefix+"locality",names.map(v=>[v,areaName(v)]));
}
function property(prefix){
 const r={};
 for(const k of ["city","town","locality","furnished"])r[k]=$(prefix+k).value;
 for(const k of ["area_value","bedrooms","bathrooms"])r[k]=$(prefix+k).valueAsNumber;
 return r;
}
function fillProperty(prefix,item){
 $(prefix+"city").value=item.city;locations(prefix);
 $(prefix+"town").value=item.town;neighborhoods(prefix);
 for(const k of ["locality","furnished","area_value","bedrooms","bathrooms"])$(prefix+k).value=item[k];
}
function route(){
 const hash=location.hash.slice(1);
 const name=["value","validation"].includes(hash)?hash:"store";
 for(const k of ["store","value","validation"])$(k).hidden=k!==name;
 document.querySelectorAll(".navlinks a").forEach(a=>{
  if(a.hash==="#"+name)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
 });
 if(hash==="browse")$("browse").scrollIntoView();else window.scrollTo(0,0);
}
function valuation(){
 const box=$("result");box.replaceChildren(node("h2",tr("تقدير سعر العرض","Estimated asking price")));
 if(!latest){box.append(node("p",tr("أدخل المواصفات لعرض السعر ونطاق التقدير بالجنيه.","Enter the specifications to calculate an estimate and range in EGP.")));return}
 box.append(node("strong",money(latest.price)),node("p",tr("النطاق التقديري","Estimated range")+" · "+money(latest.low)+" – "+money(latest.high)),node("p",tr("تغطية النطاق على الاختبار","Test-set interval coverage")+" · "+pct(report.coverage)));
}
function badge(r){
 if(r.asking<r.valuation.low)return ["below",tr("أقل من نطاق التقدير","Below estimated range")];
 if(r.asking>r.valuation.high)return ["above",tr("فوق نطاق التقدير","Above estimated range")];
 return ["within",tr("داخل نطاق التقدير","Within estimated range")];
}
function card(r){
 const el=node("article",null,"listing");
 if(r.hasPhoto||r.samplePhoto){const img=node("img");img.src=r.samplePhoto||("/photo/"+r.id);img.alt= r.samplePhoto?tr("صورة توضيحية","Illustrative photograph"):r.title;img.loading="lazy";el.append(img)}
 else el.append(node("div","⌂","noPhoto"));
 const body=node("div",null,"inner"),[kind,label]=badge(r);
 body.append(node("small",areaName(r.city)+" · "+areaName(r.town)),node("h3",r.demo?areaName(r.locality):r.title),node("p",money(r.asking),"price"),node("span",label,"badge "+kind),
 node("p",[n(r.area_value)+" "+tr("م²","m²"),n(r.bedrooms)+" "+tr("غرف","beds"),n(r.bathrooms)+" "+tr("حمامات","baths"),furniture(r.furnished)].join(" · "),"fine"));
 const det=node("details");det.append(node("summary",tr("تفاصيل السعر والتواصل","Price details and contact")),
 node("p",tr("تقدير مارس ٢٠٢٦","March 2026 estimate")+" · "+money(r.valuation.price)),node("small",money(r.valuation.low)+" – "+money(r.valuation.high)));
 if(r.demo)det.append(node("p",tr("إعلان أرشيفي للعرض التعليمي. الصورة توضيحية.","Archived teaching example with illustrative photography."),"fine"));
 else {det.append(node("p",r.seller+" · "+r.date));const contact=node("a",tr("اتصل بالبائع","Call seller")+" · "+r.phone);contact.href="tel:"+r.phone;det.append(contact)}
 const check=node("button",tr("افتح في التقييم","Open valuation"));check.onclick=()=>{fillProperty("v",r);latest=r.valuation;valuation();location.hash="value"};det.append(node("br"),check);
 const owner=!r.demo&&localStorage.getItem("dar-owner-"+r.id);
 if(owner){const remove=node("button",tr("اسحب إعلاني","Withdraw my listing"));remove.onclick=async()=>{if(!confirm(tr("سحب الإعلان من السوق؟","Withdraw your listing?")))return;try{await api("/api/remove",{id:r.id,token:owner});localStorage.removeItem("dar-owner-"+r.id);await refresh()}catch{$("matchCount").textContent=tr("تعذّر سحب الإعلان.","Withdrawal failed.")}};det.append(remove)}
 body.append(det);el.append(body);return el;
}
function browse(){
 const data=mode==="active"?listings:samples;
 const moneyField=$("budget"),minArea=$("minarea"),beds=$("minbeds");
 const limit=moneyField.value?moneyField.valueAsNumber:Infinity;
 const target=minArea.valueAsNumber||0,minBeds=beds.valueAsNumber||0;
 const town=$("filterTown").value;
 const baths=$("minBaths"), furnish=$("wantFurniture").value, position=$("wantBadge").value;
 const matches=data.filter(x=>x.asking<=limit && x.area_value>=target && x.bedrooms>=minBeds && (!town||x.town===town) && x.bathrooms>=(baths.valueAsNumber||0) && (!furnish||x.furnished===furnish) && (!position||badge(x)[0]===position));
 if($("order").value==="space")matches.sort((a,b)=>b.area_value-a.area_value||a.asking-b.asking);
 else if($("order").value==="cheap")matches.sort((a,b)=>a.asking-b.asking);
 else matches.sort((a,b)=>a.asking/a.valuation.price-b.asking/b.valuation.price);
 const valid=[moneyField,minArea,beds,baths].every(el=>el.validity.valid);
 $("list").replaceChildren(...(valid?matches.map(card):[]));
 $("matchCount").textContent=mode==="active"&&!listingsAvailable?tr("إعلانات البائعين غير متاحة حاليًا.","Seller listings are currently unavailable."):!valid?tr("راجع الحدود المدخلة.","Check the numeric limits."):matches.length?
  n(matches.length)+" "+(mode==="active"?tr("إعلان منشور مطابق","matching seller listings"):tr("مثال أرشيفي مطابق · الصور توضيحية","matching archived examples · illustrative photos")):
  (mode==="active"&&!data.length?tr("السوق جاهز لأول إعلان. انشر شقتك أو استعرض أمثلة الأرشيف.","Ready for its first listing. Publish an apartment or explore the archive examples."):tr("لا توجد شقق تطابق الشروط الحالية.","No listings match these requirements."));
}
async function refresh(){
 try{listings=await api("/api/listings");listingsAvailable=true}
 catch{listingsAvailable=false}
 if(ready)browse();
}
function table(head,rows){
 const wrap=node("div",null,"scroll"),t=node("table"),h=t.createTHead().insertRow();
 head.forEach(v=>h.append(node("th",v)));const body=t.createTBody();
 rows.forEach(row=>{const r=body.insertRow();row.forEach(v=>{r.insertCell().textContent=v})});wrap.append(t);return wrap;
}
function panel(title,...items){const e=node("article",null,"panel");e.append(node("h3",title),...items);return e}
function graph(title,file){const img=node("img");img.src="/"+file+".png";img.alt=title;return panel(title,img)}
function scores(data,classification){
 const e=node("div",null,"scores");
 Object.entries(data).forEach(([key,val])=>{const v=classification?(key==="AUC"?n(val,3):pct(val)):(key==="R²"?n(val,3):money(val));const stat=node("div",key,"stat");stat.append(node("strong",v));e.append(stat)});return e;
}
function validation(){
 const r=report, container=$("metrics");container.replaceChildren();
 const methods=Object.keys(r.folds[0].metrics);
 const folds=r.folds.flatMap(f=>methods.map(name=>{const m=f.metrics[name];return [f.start+" → "+f.endExclusive,name,n(f.train)+" / "+n(f.validation),m.MAE?money(m.MAE):"—",m.F1?pct(m.F1):"—"]}));
 const summary=methods.map(name=>{const reg="MAE" in r.folds[0].metrics[name],key=reg?"MAE":"F1",avg=r.folds.reduce((s,f)=>s+f.metrics[name][key],0)/r.folds.length;return [name,key,reg?money(avg):pct(avg)]});
 container.append(panel(tr("اختيار النموذج بالـ Cross-validation","Cross-validation model selection"),node("p",tr("كل جولة تدرّب على الإعلانات الأقدم فقط. اخترنا أقل متوسط MAE للسعر وأعلى متوسط F1 للتصنيف.","Each fold trains on earlier postings only. Selection uses lowest mean MAE for price and highest mean F1 for classification.")),table([tr("النموذج","Candidate"),tr("المقياس","Metric"),tr("متوسط الجولات","Fold mean")],summary)));
 const details=node("details");details.append(node("summary",tr("نتائج كل جولة وتواريخها (نهاية الفترة غير شاملة)","Fold scores and dates (exclusive end)")),table([tr("فترة التحقق","Validation period"),tr("النموذج","Model"),tr("تدريب / تحقق","Train / validation"),"MAE","F1"],folds));container.lastChild.append(details);
 const cv=r.cv;
 container.append(panel(tr("نتائج التحقق المجمّعة","Pooled out-of-fold validation"),node("p",n(cv.count)+" "+tr("إعلان تلقّى تنبؤًا من نموذج تدرّب على فترة أقدم.","listings predicted by models trained on earlier dates.")),scores(cv.regression,false),scores(cv.classification,true),node("h3",tr("مصفوفة الالتباس في التحقق","Validation confusion matrix")),table([tr("الفعلي / المتوقع","Actual / predicted"),tr("عند الحد أو أقل","At or below"),tr("أعلى","Above")],cv.matrix.map((row,i)=>[i?tr("أعلى","Above"):tr("عند الحد أو أقل","At or below"),...row.map(x=>n(x))]))));
 container.append(panel(tr("الاختبار النهائي · تقدير السعر","Final test · price estimation"),node("p",r.reg+" · "+tr("تدريب","Train")+" "+n(r.training)+" · "+tr("معايرة","Calibration")+" "+n(r.calibration)+" · "+tr("اختبار ٣–٤ مارس ٢٠٢٦","Test: 3–4 March 2026")+" ("+n(r.test)+")"),scores(r.regMetrics,false),node("p",tr("شمل نطاق السعر المستهدف عند ٨٠٪ نسبة ","Target 80% interval covered ")+pct(r.coverage)+tr(" من أسعار الاختبار."," of held-out asking prices."))));
 container.append(panel(tr("الاختبار النهائي · الفئة السعرية","Final test · price tier"),node("p",r.clf+" · "+tr("الفئة الإيجابية تعني سعر عرض أعلى من ","Positive class: asking price above ")+money(r.threshold)+tr(" (وسيط أول عينة تدريب)."," (first training-window median).")),scores(r.clfMetrics,true),
 node("h3",tr("مصفوفة الالتباس","Confusion matrix")),table([tr("الفعلي / المتوقع","Actual / predicted"),tr("عند الحد أو أقل","At or below"),tr("أعلى","Above")],r.matrix.map((row,i)=>[i?tr("أعلى","Above"):tr("عند الحد أو أقل","At or below"),...row.map(x=>n(x))]))));
 const charts=node("div",null,"charts");charts.append(graph(tr("منحنى ROC","ROC curve"),"roc"),graph(tr("السعر المتوقع مقابل المعلن","Predicted vs. advertised price"),"scatter"),graph(tr("متوسط الخطأ في كل جولة","Error by validation fold"),"folds"));container.append(charts);
 const sources=panel(tr("اختيار البيانات وحدود التقدير","Dataset choice and scope"),node("p",tr("اخترنا لقطة مارس لتوثيق تاريخ النشر واكتمال البناء والدفع النقدي، وأضفنا وسيط سعر المتر المحلي من لقطة فبراير عند توافره. استخدمنا تقدير سعر العرض مرجعًا لشارة السعر. الاختبار يغطي يومين من بوابة واحدة.","March records provide posting dates, completion status and cash-payment filters. February listings supply historical local unit-price medians where available. Badges compare asking prices with a model interval. Testing covers two days from one portal.")));
 for(const [title,url] of [["Property Finder Egypt · March 2026","https://www.kaggle.com/datasets/waddahali/real-estate-listings"],["Property Finder Egypt · February 2026","https://www.kaggle.com/datasets/mohammedhassan1112/egypt-property-finder"]]) {const link=node("a",title);link.href=url;sources.append(link,node("br"))}container.append(sources);
}
function translate(){
 document.documentElement.lang=ar?"ar":"en";document.documentElement.dir=ar?"rtl":"ltr";$("lang").textContent=ar?"English":"العربية";
 document.querySelectorAll("[data-ar]").forEach(s=>s.textContent=ar?s.dataset.ar:s.dataset.en);
 if(!report)return;
 options("mode",[["active",tr("إعلانات البائعين","Seller listings")],["demo",tr("أمثلة أرشيفية","Archive examples")]]);$("mode").value=mode;
 options("wantFurniture",[["",tr("الكل","Any")],...["NO","YES","PARTLY","UNKNOWN"].map(f=>[f,furniture(f)])]);
 options("wantBadge",[["",tr("الكل","Any")],["below",tr("أقل من النطاق","Below range")],["within",tr("داخل النطاق","Within range")],["above",tr("فوق النطاق","Above range")]]);
 options("order",[["space",tr("أكبر مساحة","Largest floor area")],["cheap",tr("أقل سعر","Lowest price")],["value",tr("أقل سعر نسبةً للتقدير","Lowest price relative to estimate")]]);
 options("filterTown",[["",tr("كل المناطق","All areas")],...Object.values(report.menu).flatMap(o=>Object.keys(o)).map(t=>[t,areaName(t)])]);
 for(const prefix of ["s","v"]){options(prefix+"city",Object.keys(report.menu).map(c=>[c,areaName(c)]));locations(prefix);options(prefix+"furnished",["UNKNOWN","NO","PARTLY","YES"].map(f=>[f,furniture(f)]))}
 valuation();validation();browse();route();
}
$("lang").onclick=()=>{ar=!ar;localStorage.setItem("darLang",ar?"ar":"en");translate()};
$("print").onclick=()=>window.print();
$("mode").onchange=()=>{mode=$("mode").value;browse()};
for(const id of ["budget","minarea","minbeds","filterTown","order","wantFurniture","wantBadge","minBaths"])$(id).oninput=browse;
for(const prefix of ["v","s"]){$(prefix+"city").onchange=()=>locations(prefix);$(prefix+"town").onchange=()=>neighborhoods(prefix)}
$("sell").onclick=()=>{if(ready)$("publish").showModal()};$("close").onclick=()=>$("publish").close();
$("estimateForm").oninput=()=>{latest=null;valuation()};
$("estimateForm").onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,button=f.querySelector("button");button.disabled=true;
 const spec=property("v");try{const result=await api("/api/estimate",spec);if(JSON.stringify(spec)===JSON.stringify(property("v"))){latest=result;valuation()}}catch{$("result").textContent=tr("تعذّر التقدير. راجع المدخلات.","Could not estimate. Check the inputs.")}finally{button.disabled=false}};
function imageData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
$("sellerForm").onsubmit=async ev=>{
 ev.preventDefault();const f=ev.currentTarget,button=f.querySelector(".primary");button.disabled=true;$("publishMsg").textContent="";
 try{
  const file=$("photo").files[0];
  if(file&&file.size>3000000){$("publishMsg").textContent=tr("اختار صورة أصغر من ٣ ميجابايت.","Choose a photo under 3 MB.");return}
  const payload={...property("s"),title:$("title").value,seller:$("seller").value,phone:$("phone").value.trim(),asking:$("asking").valueAsNumber,consent:$("consent").checked,photo:file?await imageData(file):null};
  const saved=await api("/api/listings",payload);localStorage.setItem("dar-owner-"+saved.id,saved.token);
  f.reset();locations("s");$("publish").close();mode="active";$("mode").value=mode;
  for(const k of ["budget","minarea","minbeds","filterTown","wantFurniture","wantBadge","minBaths"])$(k).value="";
  location.hash="browse";await refresh();
 }catch{$("publishMsg").textContent=tr("تعذّر النشر. راجع بيانات التواصل والصورة.","Could not publish. Check the contact details and photo.")}finally{button.disabled=false}
};
window.addEventListener("hashchange",route);
window.addEventListener("focus",()=>{if(ready)refresh().catch(()=>{})});
(async()=>{translate();route();try{
 [report,samples]=await Promise.all([api("/api/report"),api("/examples.json"),refresh()]);
 mode=listings.length?"active":"demo";ready=true;translate();
}catch{$("matchCount").textContent=tr("تعذّر تحميل السوق. أعد تحميل الصفحة.","Marketplace unavailable. Reload to retry.")}})();
