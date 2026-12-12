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

translate();
if (byId("roc-chart")) modelInfo().catch(() => {
  redraw = () => { byId("split").textContent = text("تعذّر تحميل نتائج الاختبار.", "Could not load evaluation results."); };
  redraw();
});
