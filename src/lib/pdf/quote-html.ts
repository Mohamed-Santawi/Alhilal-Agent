import type { QuoteBreakdown } from "../shipping/pricing";
import { readFileSync } from "node:fs";
import path from "node:path";
import { embeddedFontCss } from "./render";

type Item = { category_ar: string; product: string; cartons: { qty: number; l: number; w: number; h: number; kg: number }[] };
export type QuotePdfData = {
  code: string; created_at: string; valid_until: string;
  customer: { name: string | null; code: string; phone: string };
  items: Item[];
  b: QuoteBreakdown;
  notes: { transit: string; customs_notice: string };
  samples: boolean;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const sar = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" });
const KIND: Record<string, string> = { air: "شحن جوي", lcl: "شحن بحري جزئي (LCL) إلى الباب" };

let logoData: string | null = null;
/** Company logo (src/lib/pdf/assets/logo.png) embedded as base64 so the PDF needs no network. */
function logo() {
  if (logoData === null) {
    try { logoData = `data:image/png;base64,${readFileSync(path.join(process.cwd(), "src/lib/pdf/assets/logo.png")).toString("base64")}`; }
    catch { logoData = ""; }
  }
  return logoData ? `<img src="${logoData}" width="66" height="66" style="border-radius:12px;border:2px solid #D4AF5A;background:#FCF9F1">` : "";
}

export function quoteHtml(d: QuotePdfData) {
  const b = d.b;
  const qty = (v: number) => (b.unit === "CBM" ? `${v.toFixed(3)} CBM` : `${v} كجم`);
  const rows: [string, string][] = [
    ["عدد الكراتين", String(b.cartons_count)],
    ["الحجم الإجمالي", `${b.cbm.toFixed(3)} CBM`],
    ["الوزن الفعلي", `${b.actual_kg} كجم`],
    ...(b.kind === "air" ? ([["الوزن الحجمي (ط×ع×ر ÷ 6000)", `${b.volumetric_kg} كجم`], ["الوزن المحتسب (الأعلى)", `${b.measured} كجم`]] as [string, string][]) : []),
    ...(b.min_qty_applied ? ([["الحد الأدنى المطبّق", qty(b.min_qty)]] as [string, string][]) : []),
    ["الكمية المحتسبة", qty(b.chargeable)],
    ...(b.items.length > 1 && b.pricing === "per_item"
      ? b.items.map((i) => [`سعر ${i.product}`, `${sar(i.unit_price)} ريال لكل ${b.unit === "CBM" ? "CBM" : "كجم"}`] as [string, string])
      : ([[b.items.length > 1 ? `سعر الوحدة (بسعر الأعلى: ${b.rate.category_ar})` : "سعر الوحدة", `${sar(b.rate.unit_price)} ريال لكل ${b.unit === "CBM" ? "CBM" : "كجم"}`]] as [string, string][])),
  ];
  const money: [string, string, boolean?][] = [
    [b.min_charge_applied ? "سعر الشحن (الحد الأدنى)" : "سعر الشحن", sar(b.freight)],
    ...b.surcharges.map((s) => [`${s.name_ar}${s.kind === "percent" ? ` (${s.amount}%)` : ""}`, sar(s.value)] as [string, string]),
    ...(b.remote.value ? ([[`التوصيل للمناطق النائية (${b.cartons_count} × ${sar(b.remote.fee_per_carton ?? 0)})`, sar(b.remote.value)]] as [string, string][]) : []),
    ["الإجمالي قبل الضريبة", sar(b.subtotal)],
    [`ضريبة القيمة المضافة ${b.vat_rate}%`, sar(b.vat_amount)],
    ["الإجمالي شامل الضريبة", sar(b.total), true],
  ];

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${embeddedFontCss()}
*{box-sizing:border-box}body{margin:0;font-family:Tajawal,sans-serif;color:#1e293b;font-size:12.5px;line-height:1.7}
.page{padding:28px 34px 70px}
.head{display:flex;justify-content:space-between;align-items:center;background:#0B1B3A;border-bottom:3px solid #D4AF5A;color:#fff;border-radius:14px;padding:18px 22px}
.brand{display:flex;gap:12px;align-items:center}.brand h1{margin:0;font-size:20px;color:#E9C77B}.brand p{margin:0;font-size:11px;color:#cbd5e1}.brand .en{color:#C9A55A;letter-spacing:1.5px;font-size:10px;direction:ltr;text-align:right}
.doc{text-align:left}.doc h2{margin:0;font-size:22px;color:#fff}.doc p{margin:0;font-size:12px;color:#E9C77B;direction:ltr}
.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}
.box{background:#F8F6F0;border-radius:10px;padding:9px 12px}.box b{display:block;font-size:10.5px;color:#8A6A22;font-weight:700}.box span{font-size:13px;font-weight:700;color:#0B1B3A}
h3{font-size:14px;color:#0B1B3A;margin:18px 0 8px;border-right:4px solid #D4AF5A;padding-right:8px}
table{width:100%;border-collapse:collapse}th{background:#0B1B3A;color:#fff;font-weight:700;font-size:11.5px;padding:7px 8px;text-align:right}
td{padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:12px}.num{direction:ltr;text-align:left;white-space:nowrap}
.two{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.kv td:first-child{color:#475569}.kv td:last-child{font-weight:700;text-align:left;white-space:nowrap}
.kv .total td{background:#0B1B3A;color:#E9C77B;font-size:15px;font-weight:700;border:none}
.notes{background:#FFFBEB;border:1px solid #F5E1A4;border-radius:10px;padding:10px 14px;font-size:11.5px;color:#713f12;margin-top:16px}
.notes li{margin-bottom:3px}.sample{background:#EFF6FF;color:#1e40af;border-radius:8px;padding:6px 12px;font-size:11px;margin-top:10px;text-align:center}
.foot{position:fixed;bottom:0;left:0;right:0;background:#F8F6F0;color:#64748b;font-size:10.5px;text-align:center;padding:10px}
</style></head><body><div class="page">
  <div class="head">
    <div class="brand">${logo()}<div><h1>هلال الشرق للتجارة</h1><p class="en">HILAL ALSHARQ TRADING CO., LTD</p><p>استيراد وشحن من الصين إلى السعودية</p></div></div>
    <div class="doc"><h2>عرض سعر شحن</h2><p>${esc(d.code)}</p></div>
  </div>

  <div class="meta">
    <div class="box"><b>العميل</b><span>${esc(d.customer.name ?? "—")}</span></div>
    <div class="box"><b>رقم العميل / الجوال</b><span style="display:block">${esc(d.customer.code)}</span><span dir="ltr" style="display:block;text-align:right;font-size:12px">${esc(d.customer.phone)}</span></div>
    <div class="box"><b>تاريخ العرض</b><span class="num" style="display:block;text-align:right">${day(d.created_at)}</span></div>
    <div class="box"><b>صالح حتى</b><span class="num" style="display:block;text-align:right">${day(d.valid_until)}</span></div>
  </div>
  <div class="meta" style="grid-template-columns:1fr 1fr;margin-top:0">
    <div class="box"><b>طريقة الشحن</b><span>${esc(KIND[b.kind] ?? b.kind)}</span></div>
    <div class="box"><b>التوصيل إلى</b><span>${esc(b.remote.city)}${b.remote.is_remote ? " (منطقة نائية)" : ""}</span></div>
  </div>

  <h3>المنتجات</h3>
  <table><thead><tr><th>#</th><th>المنتج</th><th>النوع</th><th>الكراتين</th><th>المقاس (سم)</th><th>وزن الكرتونة</th></tr></thead><tbody>
  ${d.items.flatMap((it, i) => it.cartons.map((c, j) => `<tr>
    <td>${j === 0 ? i + 1 : ""}</td><td>${j === 0 ? esc(it.product) : ""}</td><td>${j === 0 ? esc(it.category_ar) : ""}</td>
    <td class="num">${c.qty}</td><td class="num">${c.l} × ${c.w} × ${c.h}</td><td class="num">${c.kg} kg</td></tr>`)).join("")}
  </tbody></table>

  <div class="two">
    <div><h3>القياسات</h3><table class="kv"><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</tbody></table></div>
    <div><h3>التكلفة (ريال سعودي)</h3><table class="kv"><tbody>${money.map(([k, v, t]) => `<tr${t ? ' class="total"' : ""}><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</tbody></table></div>
  </div>

  <div class="notes"><ul style="margin:0;padding-right:18px">
    <li>السعر شامل التخليص الجمركي والتوصيل من مستودعنا في الصين إلى باب العميل.</li>
    ${b.remote.pending ? "<li>المدينة خارج المناطق الرئيسية، وسيؤكد فريقنا رسوم التوصيل المحلي.</li>" : ""}
    <li>مدة الوصول: ${esc(d.notes.transit)}</li>
    <li>السعر مبدئي، والسعر النهائي حسب الوزن والحجم الفعلي عند الاستلام في مستودعنا.</li>
    ${d.notes.customs_notice ? `<li>${esc(d.notes.customs_notice)}</li>` : ""}
  </ul></div>
  ${d.samples ? '<div class="sample">الأسعار المعروضة حالياً تجريبية</div>' : ""}
</div>
<div class="foot">هلال الشرق للتجارة · لإكمال الطلب اضغط «إكمال الطلب» في محادثة الواتساب · ${esc(d.code)}</div>
</body></html>`;
}
