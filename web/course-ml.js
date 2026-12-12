"use strict";

const byId = (id) => document.getElementById(id);
let arabic = localStorage.getItem("darLang") !== "en";
const text = (ar, en) => arabic ? ar : en;
const format = (value, options) => new Intl.NumberFormat(text("ar-EG", "en-GB"), options).format(value);
let redraw = () => {};

function translate() {
  document.documentElement.lang = text("ar", "en");
  document.documentElement.dir = text("rtl", "ltr");
  document.querySelectorAll("[data-ar][data-en]").forEach((item) => {
    item.textContent = text(item.dataset.ar, item.dataset.en);
  });
  byId("lang").textContent = text("English", "العربية");
  redraw();
}

byId("lang").onclick = () => {
  arabic = !arabic;
  localStorage.setItem("darLang", text("ar", "en"));
  translate();
};

async function json(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}

async function modelInfo() {
  const info = await json("/classifier-metrics.json");
  let charts = [];
  redraw = () => {
    const low = text("عند الحد أو أقل", "At or below");
    const high = text("أعلى من الحد", "Above");
    byId("split").textContent = text(
      `${format(info.train)} تدريب · ${format(info.test)} اختبار · الحد ${format(info.threshold)} ج.م.`,
      `${format(info.train)} training · ${format(info.test)} test · Threshold EGP ${format(info.threshold)}`);
    const metrics = [["accuracy", "الدقة", "Accuracy"], ["precision", "الإحكام", "Precision"],
      ["recall", "الاستدعاء", "Recall"], ["f1", "F1", "F1"], ["auc", "ROC AUC", "ROC AUC"]];
    byId("metrics").replaceChildren(...metrics.map(([key, ar, en]) => {
      const entry = document.createElement("div");
      entry.className = "stat";
      const label = document.createElement("dt");
      label.textContent = text(ar, en);
      const value = document.createElement("dd");
      value.textContent = format(info[key], { style: "percent", maximumFractionDigits: 1 });
      entry.append(label, value);
      return entry;
    }));
    const table = document.createElement("table");
    const heading = table.createTHead().insertRow();
    [text("فعلي / متوقع", "Actual / Predicted"), low, high].forEach((item) => {
      const cell = document.createElement("th");
      cell.textContent = item;
      heading.append(cell);
    });
    const body = table.createTBody();
    info.matrix.forEach((counts, index) => {
      const row = body.insertRow();
      [index ? high : low, ...counts.map((value) => format(value))].forEach((value) => {
        row.insertCell().textContent = value;
      });
    });
    byId("matrix-table").replaceChildren(table);
    charts.forEach((chart) => chart.destroy());
    if (!window.Chart) return;
    charts = [
      new Chart(byId("roc-chart"), { type: "line", data: { datasets: [
        { label: "ROC", data: info.roc, borderColor: "#176250", pointRadius: 0 },
        { label: text("مرجع عشوائي", "Random baseline"), data: [{x:0,y:0},{x:1,y:1}], borderColor: "#9b8e78", borderDash: [4, 4], pointRadius: 0 }
      ] }, options: { maintainAspectRatio: false, scales: {
        x: { type: "linear", min: 0, max: 1, title: { display: true, text: text("معدل الإيجابيات الخاطئة", "False positive rate") } },
        y: { min: 0, max: 1, title: { display: true, text: text("معدل الإيجابيات الصحيحة", "True positive rate") } }
      } } }),
      new Chart(byId("matrix-chart"), { type: "bar", data: { labels: [low, high], datasets: [
        { label: text("متوقع عند الحد أو أقل", "Predicted at or below"), data: info.matrix.map((row) => row[0]), backgroundColor: "#176250" },
        { label: text("متوقع أعلى من الحد", "Predicted above"), data: info.matrix.map((row) => row[1]), backgroundColor: "#a56733" }
      ] }, options: { maintainAspectRatio: false, scales: { x: { title: { display: true, text: text("الفئة الفعلية", "Actual class") } }, y: { beginAtZero: true } } } })
    ];
  };
  redraw();
}

async function prediction(form) {
  const status = byId("prediction-result");
  const button = form.querySelector("button");
  status.textContent = text("جاري تحميل الخيارات…", "Loading options…");
  const options = await json("/api/predict/options");
  const update = (name, values, labels = {}) => {
    const field = form.elements[name];
    const current = field.value;
    field.replaceChildren(...values.map((value) => new Option(labels[value] ?? value, value)));
    if (values.includes(current)) field.value = current;
  };
  function localities() {
    update("locality", options.locations[form.elements.city.value][form.elements.town.value]);
  }
  function towns() {
    update("town", Object.keys(options.locations[form.elements.city.value]));
    localities();
  }
  let state = "ready";
  let result;
  let revision = 0;
  redraw = () => {
    update("city", Object.keys(options.locations), arabic ? { Cairo: "القاهرة", Giza: "الجيزة" } : {});
    update("furnished", options.furnished, arabic ?
      {YES:"مفروش", NO:"بدون فرش", PARTLY:"فرش جزئي", UNKNOWN:"غير محدد"} :
      {YES:"Furnished", NO:"Unfurnished", PARTLY:"Partly furnished", UNKNOWN:"Unknown"});
    towns();
    if (state === "loading") status.textContent = text("جاري التصنيف…", "Predicting…");
    else if (state === "error") status.textContent = text("تعذّر التصنيف. راجع المدخلات وحاول تاني.", "Prediction failed. Check your inputs and try again.");
    else if (state === "done") {
      const label = result.prediction === "above_threshold" ? text("أعلى من الحد", "Above threshold") : text("عند الحد أو أقل", "At or below threshold");
      const probability = format(result.probability_above, {style:"percent", maximumFractionDigits:1});
      status.textContent = text(`${label} · الحد ${format(result.threshold_egp)} ج.م. · احتمال تجاوزه ${probability}`,
        `${label} · Threshold EGP ${format(result.threshold_egp)} · Probability above threshold ${probability}`);
    } else status.textContent = "";
  };
  form.elements.city.onchange = towns;
  form.elements.town.onchange = localities;
  form.addEventListener("input", () => {
    revision += 1;
    state = "ready";
    status.textContent = "";
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submitted = revision;
    const data = Object.fromEntries(new FormData(form));
    for (const name of ["area_value", "bedrooms", "bathrooms"]) data[name] = Number(data[name]);
    state = "loading";
    button.disabled = true;
    redraw();
    try {
      const response = await json("/api/predict", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
      if (submitted === revision) { result = response; state = "done"; }
    } catch {
      if (submitted === revision) state = "error";
    } finally {
      button.disabled = false;
      redraw();
    }
  };
  button.disabled = false;
  redraw();
}

translate();
const form = byId("classification-form");
if (form) prediction(form).catch(() => {
  redraw = () => { byId("prediction-result").textContent = text("تعذّر تحميل خيارات التصنيف.", "Could not load prediction options."); };
  redraw();
});
if (byId("roc-chart")) modelInfo().catch(() => {
  redraw = () => { byId("split").textContent = text("تعذّر تحميل نتائج الاختبار.", "Could not load evaluation results."); };
  redraw();
});
