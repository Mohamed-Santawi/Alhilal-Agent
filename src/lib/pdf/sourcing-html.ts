import { readFileSync } from "node:fs";
import path from "node:path";
import { embeddedFontCss } from "./render";
import { SUPPLIER_FIELDS, type SourcingRequest } from "../sourcing/types";

/**
 * «نموذج دراسة وتوريد المنتج» in the Hilal Alsharq quote style (navy + gold).
 *  - mode "request": the customer's part only (sections 1, 2, 3) — sent right after the web form.
 *  - mode "report":  all six sections: customer 1, 2, 3 then company 4, 5, 6 — sent when staff finish the study.
 */
export type SourcingPdfOptions = {
  mode: "request" | "report";
  photos: Record<string, string>; // storage path → data URI
  feeText: string;                // e.g. "500 ريال + الضريبة"
  days: string;                   // "من 5 إلى 7 أيام عمل تقريبية"
  showFactory: boolean;
  serviceName: string;
};

let logoData: string | null = null;
const logo = () => {
  if (logoData === null) {
    try { logoData = `data:image/png;base64,${readFileSync(path.join(process.cwd(), "src/lib/pdf/assets/logo.png")).toString("base64")}`; }
    catch { logoData = ""; }
  }
  return logoData;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" }) : "");
const L = (ar: string, en: string) => `<span class="ar">${ar}</span><span class="en">${en}</span>`;
const H = (n: number, ar: string, en: string) => `<h3><span class="n">${n}</span>${ar}<small>${en}</small></h3>`;
/** A value, or a dashed blank line when empty (printable form). */
const V = (v: unknown, cls = "") => (v === null || v === undefined || String(v).trim() === ""
  ? `<div class="blank ${cls}"></div>` : `<div class="val ${cls}">${esc(v).replace(/\n/g, "<br>")}</div>`);
const box = (on: boolean) => (on ? "☑" : "☐");

const ICON = {
  lock: `<svg viewBox="0 0 24 24" width="24" height="24"><rect x="5" y="10" width="14" height="10" rx="2" fill="#D4AF5A"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#0B1B3A" stroke-width="2"/></svg>`,
  star: `<svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.5 5.7 21l1.5-7L2 9.3l7-.8z" fill="#D4AF5A"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" width="24" height="24"><rect x="3" y="13" width="4" height="8" fill="#0B1B3A"/><rect x="10" y="8" width="4" height="13" fill="#D4AF5A"/><rect x="17" y="3" width="4" height="18" fill="#0B1B3A"/></svg>`,
  coin: `<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#D4AF5A"/><text x="12" y="16.5" font-size="12" text-anchor="middle" fill="#0B1B3A" font-weight="700">$</text></svg>`,
};

/** Footer repeated on every page (Chromium footer template: inline styles only). */
export const SOURCING_FOOTER = `<div style="width:100%;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#0B1B3A;border-top:3px solid #D4AF5A;color:#fff;font-family:Arial,sans-serif;font-size:8.5px;padding:8px 24px;display:flex;justify-content:space-between;align-items:center">
  <span style="color:#E9C77B"><span class="pageNumber"></span> / <span class="totalPages"></span></span>
  <span dir="ltr">+966 13 820 4707 (105) &nbsp;•&nbsp; alderbas777@gmail.com &nbsp;•&nbsp; 3rd Floor – Al Bandariyah Towers (B), Prince Faisal Bin Fahd Rd</span>
</div>`;

const QUALITY: Record<string, string> = { low: "منخفضة / Low", medium: "متوسطة / Medium", high: "مرتفعة / High" };

export function sourcingHtml(r: SourcingRequest, o: SourcingPdfOptions) {
  const report = o.mode === "report";
  const products = r.products.length ? r.products : [{ name: "", description: "", photos: [], quantity: "", budget: "" }];
  const sups = [0, 1, 2].map((i) => r.suppliers[i] ?? {});
  const filled = sups.map((s) => Object.values(s).some((v) => String(v ?? "").trim()));
  const cols = sups.slice(0, Math.max(1, filled.lastIndexOf(true) + 1)); // only the suppliers staff filled in
  const factory = (v: string | undefined) => (o.showFactory || r.approved_at ? v : v ? "يُكشف بعد الاعتماد" : v);
  const rec = r.recommended ? sups[r.recommended - 1] : null;

  const section1 = `${H(1, "بيانات العميل", "Client Information")}
  <div class="grid" style="grid-template-columns:1.3fr 1fr 1.3fr 1fr">
    <div class="f">${L("اسم العميل", "Client Name")}${V(r.client_name)}</div>
    <div class="f">${L("رقم الجوال", "Mobile Number")}${V(r.client_phone, "ltr")}</div>
    <div class="f">${L("البريد الإلكتروني", "Email")}${V(r.client_email, "ltr")}</div>
    <div class="f">${L("الدولة / المدينة", "Country / City")}${V(r.client_location)}</div>
  </div>`;

  const section2 = `${H(2, "تفاصيل المنتج المطلوب", "Product Details")}
  <table class="prod"><thead><tr>
    <th style="width:22px">#</th><th>${L("اسم المنتج", "Product Name")}</th><th>${L("وصف مختصر للمنتج", "Brief Description")}</th>
    <th style="width:120px">${L("صورة مرجعية", "Reference Image")}</th><th style="width:95px">${L("الكمية التقريبية", "Est. Quantity")}</th><th style="width:95px">${L("الميزانية التقريبية", "Est. Budget")}</th>
  </tr></thead><tbody>
  ${products.map((p, i) => `<tr>
    <td class="c">${i + 1}</td><td>${V(p.name)}</td><td>${V(p.description)}</td>
    <td class="c">${p.photos.map((ph) => o.photos[ph] ? `<img src="${o.photos[ph]}">` : "").join("") || '<span class="muted">—</span>'}</td>
    <td>${V(p.quantity)}</td><td>${V(p.budget)}</td></tr>`).join("")}
  </tbody></table>
  <div class="grid" style="grid-template-columns:1fr 1.25fr 1fr 1.25fr;margin-top:8px">
    <div class="f">${L("هل يوجد شعار أو تخصيص؟", "Logo or Customization?")}<div class="chk"><span>${box(r.customization === "yes")} نعم / Yes</span><span>${box(r.customization === "no")} لا / No</span></div></div>
    <div class="f">${L("المستوى المطلوب للجودة", "Quality Level Required")}<div class="chk">${(["low", "medium", "high"] as const).map((q) => `<span>${box(r.quality === q)} ${QUALITY[q]}</span>`).join("")}</div></div>
    <div class="f">${L("موعد الاستلام المطلوب", "Required Delivery Time")}${V(r.delivery_time)}</div>
    <div class="f">${L("ملاحظات إضافية", "Additional Notes")}${V(r.notes)}</div>
  </div>`;

  const section3Extra = `${H(3, "معلومات إضافية (اختياري)", "Additional Information (Optional)")}
  <div class="grid" style="grid-template-columns:1fr 1fr 2fr">
    <div class="f">${L("هل تحتاج عينات؟", "Do you need samples?")}<div class="chk"><span>${box(r.samples === true)} نعم / Yes</span><span>${box(r.samples === false)} لا / No</span></div></div>
    <div class="f">${L("عدد العينات المطلوبة", "Number of Samples Required")}${V(r.samples ? r.samples_count : "")}</div>
    <div class="f">${L("ملاحظات أخرى", "Other Notes")}${V(r.other_notes)}</div>
  </div>`;

  const section4Suppliers = `${H(4, "الموردون المرشحون", "Shortlisted Suppliers")}
  <table class="sup"><thead><tr><th style="text-align:right;width:34%"><span class="ar" style="color:#fff">البيان</span><span class="en" style="color:#E9C77B">Item</span></th>
    ${cols.map((_, i) => `<th class="${r.recommended === i + 1 ? "recth" : ""}"><span class="ar" style="color:#fff">المورد ${i + 1}${r.recommended === i + 1 ? " ⭐" : ""}</span><span class="en" style="text-align:center;color:#E9C77B">Supplier ${i + 1}</span></th>`).join("")}</tr></thead>
    <tbody>${SUPPLIER_FIELDS.map((f) => `<tr><td class="k">${L(f.ar, f.en)}</td>${cols.map((s, i) =>
      `<td class="${r.recommended === i + 1 ? "rec" : ""}">${esc(f.key === "factory_name" ? factory(s[f.key]) : s[f.key]) || ""}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>`;

  const section5Rec = `<div class="col">${H(5, "التوصية النهائية", "Final Recommendation")}
    <div class="line">${L("المورد الموصى به", "Recommended Supplier")}${V(r.recommended ? `المورد ${r.recommended}${rec?.factory_name && (o.showFactory || r.approved_at) ? ` — ${rec.factory_name}` : ""}` : "")}</div>
    <div class="line">${L("سبب التوصية", "Reason for Recommendation")}${V(r.recommendation_reason, "multi")}</div>
    <div class="line">${L("السعر الإجمالي التقديري", "Total Estimated Price (CIF)")}${V(r.total_estimated, "big")}</div>
    <div class="line">${L("ملاحظات إضافية", "Additional Notes")}${V(r.recommendation_notes, "multi")}</div>
  </div>`;

  const section6Approval = `<div class="col">${H(6, "اعتماد التقرير", "Report Approval")}
    <div class="line">${L("اسم العميل", "Client Name")}${V(r.approved_name)}</div>
    <div class="line">${L("التوقيع", "Signature")}${r.approved_at
      ? `<div class="sig ok">✅ تم الاعتماد إلكترونياً عبر واتساب<br><span dir="ltr">${esc(r.client_phone ?? "")}</span></div>`
      : `<div class="sig"><span>للاعتماد اضغط «اعتماد التقرير» في محادثة الواتساب</span></div>`}</div>
    <div class="line">${L("التاريخ", "Date")}${V(day(r.approved_at))}</div>
  </div>`;

  const features = `<div class="features">
    <div class="feat">${ICON.lock}${L("سرية تامة", "Confidentiality Guaranteed")}<p>نلتزم بالحفاظ على سرية جميع معلوماتك.</p></div>
    <div class="feat">${ICON.star}${L("خبرة موثوقة", "Trusted Expertise")}<p>فريق متخصص في البحث عن أفضل المصانع والموردين في الصين.</p></div>
    <div class="feat">${ICON.chart}${L("دراسة شاملة", "Comprehensive Analysis")}<p>مقارنة دقيقة لضمان أفضل جودة وسعر وموعد تسليم.</p></div>
    <div class="feat">${ICON.coin}${L("رسوم خدمة مستردة", "Service Fee Refundable")}<p>تُخصم رسوم البحث بالكامل عند تنفيذ الطلب معنا.</p></div>
  </div>`;

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
${embeddedFontCss()}
*{box-sizing:border-box}body{margin:0;font-family:Tajawal,sans-serif;color:#1e293b;font-size:11.5px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.wrap{padding:0 30px}
.ar{display:block;font-weight:700;color:#0B1B3A}.en{display:block;font-size:9px;color:#64748b;direction:ltr;text-align:right;font-weight:400}
.head{display:flex;justify-content:space-between;align-items:center;background:#0B1B3A;border-bottom:3px solid #D4AF5A;border-radius:14px;padding:14px 20px;color:#fff}
.brand{display:flex;gap:12px;align-items:center}.brand img{width:64px;height:64px;border-radius:12px;border:2px solid #D4AF5A;background:#FCF9F1}
.brand h1{margin:0;font-size:18px;color:#E9C77B}.brand p{margin:0;font-size:10px;color:#cbd5e1}.brand .e{color:#C9A55A;letter-spacing:1.5px;direction:ltr;text-align:right}
.title{text-align:center}.title h2{margin:0;font-size:20px;color:#fff}.title p{margin:0;font-size:10.5px;color:#E9C77B;letter-spacing:2px;direction:ltr}
.reqmeta{min-width:165px;font-size:11px}.reqmeta div{display:flex;justify-content:space-between;gap:8px;margin:2px 0;color:#E9C77B}.reqmeta b{color:#fff;direction:ltr}
.notice{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0 0}
.notice div{background:#FFFBEB;border:1px solid #F5E1A4;border-radius:10px;padding:7px 12px;font-size:10.5px;color:#713f12}.notice .en{color:#92742e;font-size:8.5px}
h3{font-size:13px;color:#0B1B3A;margin:10px 0 6px;border-right:4px solid #D4AF5A;padding-right:8px;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;break-after:avoid}
h3 small{font-size:10px;color:#8A6A22;font-weight:700;direction:ltr;letter-spacing:.5px}
h3 .n{background:#0B1B3A;color:#E9C77B;border-radius:6px;padding:0 7px;font-size:11px}
.grid{display:grid;gap:8px}
.f{background:#F8F6F0;border-radius:10px;padding:6px 10px;min-height:50px}
.val{font-weight:700;color:#0f172a;margin-top:3px;font-size:11.5px;word-break:break-word;unicode-bidi:plaintext}.val.ltr{direction:ltr;text-align:right}
.val.big{font-size:15px;color:#8A6A22}
.blank{border-bottom:1px dashed #cbb98a;height:22px;margin-top:2px}.blank.multi{height:60px;border:none;background:repeating-linear-gradient(to bottom,transparent 0 19px,#cbb98a 19px 20px)}
.chk{font-size:10.5px;color:#0B1B3A;margin-top:5px;display:flex;flex-wrap:wrap;gap:3px 12px}.chk span{white-space:nowrap}
table{width:100%;border-collapse:collapse}tr{break-inside:avoid}
th{background:#0B1B3A;color:#fff;font-weight:700;font-size:10.5px;padding:6px 8px;text-align:right}th .ar{color:#fff}th .en{color:#E9C77B}
td{border-bottom:1px solid #e2e8f0;padding:4px 8px;vertical-align:top;unicode-bidi:plaintext}
.prod td .val{margin-top:0}.prod td .blank{height:18px}.prod img{width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid #E8D9B0;margin:1px}
.c{text-align:center}.muted{color:#94a3b8}
.sup th{text-align:center}.sup td{border-left:1px solid #eef2f7;height:21px;padding:2px 6px;font-size:10.5px;font-weight:700;text-align:center;vertical-align:middle}
.sup td.k{background:#F8F6F0;text-align:right;font-weight:400}.sup td.k .ar{font-size:10px;line-height:1.3}.sup td.k .en{font-size:7.5px;line-height:1.2}
.sup td.rec{background:#FFF8E6}.sup th.recth{background:#8A6A22}
.cols{display:grid;gap:10px}
.col{background:#F8F6F0;border-radius:12px;padding:2px 14px 12px;border-top:3px solid #D4AF5A;break-inside:avoid}
.line{margin:10px 0}
.sig{border:1.5px dashed #cbb98a;border-radius:8px;height:70px;margin-top:4px;background:#fff;display:flex;align-items:center;justify-content:center;text-align:center;color:#94a3b8;font-size:10px;padding:6px}
.sig.ok{border-style:solid;border-color:#22c55e;color:#166534;background:#f0fdf4;font-weight:700;font-size:11px}
.features{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:16px;break-inside:avoid}
.feat{border:1px solid #E8D9B0;border-radius:12px;padding:8px;text-align:center;background:#fff}
.feat .ar{font-size:11.5px;margin-top:3px}.feat .en{text-align:center;color:#8A6A22;margin-bottom:3px}.feat p{margin:0;font-size:9.5px;color:#475569}
.p2{break-before:page;padding-top:4px}.mini{padding:8px 18px}.mini .brand img{width:44px;height:44px}.mini h1{font-size:15px}.mini .title h2{font-size:15px}
.stamp{margin-top:10px;background:#0B1B3A;color:#E9C77B;border-radius:10px;padding:8px 14px;font-size:11px;display:flex;justify-content:space-between}
</style></head><body><div class="wrap">
  <div class="head">
    <div class="brand">${logo() ? `<img src="${logo()}">` : ""}<div><h1>هلال الشرق للتجارة</h1><p class="e">HILAL ALSHARQ TRADING CO., LTD</p><p>استيراد وشحن من الصين إلى السعودية</p></div></div>
    <div class="title"><h2>نموذج دراسة وتوريد المنتج</h2><p>PRODUCT SOURCING REPORT</p></div>
    <div class="reqmeta"><div>رقم الطلب: <b>${esc(r.code)}</b></div><div>تاريخ الطلب: <b>${day(r.created_at)}</b></div><div>الخدمة: <b style="direction:rtl">${esc(o.serviceName)}</b></div>${report ? `<div>تاريخ التقرير: <b>${day(r.report_sent_at ?? new Date().toISOString())}</b></div>` : ""}</div>
  </div>

  <div class="notice">
    <div><b>مدة إعداد التقرير:</b> ${esc(o.days)}، مع مراعاة عطلة نهاية الأسبوع والعطل الرسمية في الصين.
      <span class="en">Report preparation time: 5 to 7 working days, considering Chinese weekends and public holidays.</span></div>
    <div>يتم البدء في البحث بعد تحويل رسوم الخدمة وقدرها <b>${esc(o.feeText)}</b> (تُخصم الرسوم عند تنفيذ الطلب معنا).
      <span class="en">The search starts after the service fee is paid (deducted upon order placement with us).</span></div>
  </div>

  <!-- Customer part: 1, 2, 3 -->
  ${section1}
  ${section2}
  ${section3Extra}
  ${report ? `<!-- Company part: 4, 5, 6 -->
  <div class="p2"><div class="head mini"><div class="brand">${logo() ? `<img src="${logo()}">` : ""}<div><h1>هلال الشرق للتجارة</h1><p class="e">HILAL ALSHARQ TRADING CO., LTD</p></div></div>
      <div class="title"><h2>تقرير دراسة التوريد</h2><p>PRODUCT SOURCING REPORT</p></div><div class="reqmeta"><div>رقم الطلب: <b>${esc(r.code)}</b></div></div></div>
    ${section4Suppliers}
    <div class="cols" style="margin-top:12px;grid-template-columns:1.4fr 1fr">${section5Rec}${section6Approval}</div>
    ${features}</div>`
  : `<div class="stamp"><span>✅ تم استلام طلبك، ويبدأ فريقنا البحث بعد تأكيد دفع رسوم الخدمة.</span><span dir="ltr">${esc(r.code)}</span></div>
  ${features}`}
</div></body></html>`;
}
