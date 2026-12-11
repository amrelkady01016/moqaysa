const el=id=>document.getElementById(id);
const format=value=>new Intl.NumberFormat("ar-EG",{maximumFractionDigits:2}).format(value);
function add(values){
 const row=el("quote").content.firstElementChild.cloneNode(true);
 for(const field of row.querySelectorAll("[data-k]")) field.value=values[field.dataset.k]??"";
 row.querySelector(".remove").onclick=()=>{row.remove();calculate()};
 el("quotes").append(row);calculate();
}
function calculate(){
 let winner="",lowest=Infinity;
 for(const row of el("quotes").children){
  const fields=Object.fromEntries([...row.querySelectorAll("[data-k]")].map(f=>[f.dataset.k,f.value]));
  const {supplier,box,unit,price,delivery,discount}=fields;
  const area=el("area").valueAsNumber,waste=el("waste").valueAsNumber;
  const valid=area>0 && waste>=0 && waste<=100 && +box>0 && +price>0 && +discount>=0 && +discount<=100 && +delivery>=0;
  const out=row.querySelector("output"),detail=row.querySelector("details p");
  if(!valid){out.textContent="راجع المساحة والأسعار والنسب";detail.textContent="";continue}
  const cartons=Math.ceil(Math.round(area*(1+waste/100)/box*1e9)/1e9);
  const purchased=cartons*box;
  const goods=(unit==="box"?cartons:purchased)*price*(1-discount/100);
  const total=goods+Number(delivery);
  out.textContent=format(total)+(delivery===""?" جنيه قبل النقل":" جنيه شامل النقل");
  detail.textContent=format(cartons)+" كرتونة تغطي "+format(purchased)+" م². تكلفة البضاعة بعد الخصم "+format(goods)+" جنيه.";
  if(delivery!=="" && total<lowest){lowest=total;winner=supplier.trim()||"مورد بدون اسم"}
 }
 el("best").textContent=winner?"أقل عرض مكتمل: "+winner+" · "+format(lowest)+" جنيه":"أضف عرضًا مكتملًا لحساب أقل تكلفة.";
}
document.addEventListener("input",calculate);
el("add").onclick=()=>add({box:1.5,unit:"box",discount:0});
el("print").onclick=()=>window.print();
add({supplier:"المورد الأول",box:1.5,unit:"sqm",price:280,delivery:500,discount:0});
add({supplier:"المورد الثاني",box:1.8,unit:"box",price:520,delivery:0,discount:3});
