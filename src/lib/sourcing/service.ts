import { db } from "../supabase";
import { wa, WaApiError } from "../whatsapp/send";
import { audit, logOutbound } from "../bot/repo";
import { createTask } from "../bot/tasks";
import { getShippingSettings } from "../shipping/repo";
import { flatParam, listStages } from "../orders/orders";
import { htmlToPdf } from "../pdf/render";
import { SOURCING_FOOTER, sourcingHtml } from "../pdf/sourcing-html";
import {
  MAX_PRODUCTS, MAX_SOURCING_PHOTOS, SUPPLIER_FIELDS, isSourcingService,
  type SourcingProduct, type SourcingRequest, type Supplier,
} from "./types";

type Btn = { id: string; title: string };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const clip = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const opt = (v: unknown, max: number) => clip(v, max) || null;

export const SRC_IDS = {
  view: (id: string) => `src:view:${id}`,
  edit: (id: string) => `src:edit:${id}`,
  approve: (id: string) => `src:ok:${id}`,
  integrated: (id: string) => `src:full:${id}`,
  samples: (id: string) => `src:smp:${id}`,
};

export async function getSourcing(id: string): Promise<SourcingRequest | null> {
  const r = await db().from("sourcing_requests").select("*").eq("id", id).maybeSingle();
  return (r.data as SourcingRequest | null) ?? null;
}

export async function sourcingServices() {
  const r = await db().from("services").select("key, name_ar, description_ar, base_price, percentage, active")
    .in("key", ["factory_1", "factory_3", "integrated_sourcing"]);
  const all = (r.data ?? []) as { key: string; name_ar: string; description_ar: string | null; base_price: number | null; percentage: number | null; active: boolean }[];
  return {
    options: all.filter((s) => isSourcingService(s.key) && s.active && s.base_price !== null)
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((s) => ({ key: s.key, name_ar: s.name_ar, fee: Number(s.base_price) })),
    commission: Number(all.find((s) => s.key === "integrated_sourcing")?.percentage ?? 5),
  };
}

const feeText = (fee: number) => `${fee.toLocaleString("en-US")} ريال + الضريبة`;

// ---------------------------------------------------------------- PDF

/** Downloads the product photos (private bucket) as data URIs for the PDF. */
async function photoData(paths: string[]) {
  const out: Record<string, string> = {};
  await Promise.all(paths.map(async (p) => {
    const d = await db().storage.from("quote-photos").download(p);
    if (d.data) out[p] = `data:${d.data.type || "image/jpeg"};base64,${Buffer.from(await d.data.arrayBuffer()).toString("base64")}`;
  }));
  return out;
}

export const sourcingPdfName = (r: { code: string }, mode: "request" | "report") =>
  `${mode === "report" ? "تقرير-التوريد" : "طلب-توريد"}-${r.code}.pdf`;

export async function buildSourcingPdf(r: SourcingRequest, mode: "request" | "report") {
  const [settings, svc, photos] = await Promise.all([
    getShippingSettings(),
    db().from("services").select("name_ar, base_price").eq("key", r.service_key).single(),
    photoData(r.products.flatMap((p) => p.photos).slice(0, MAX_PRODUCTS * MAX_SOURCING_PHOTOS)),
  ]);
  const html = sourcingHtml(r, {
    mode, photos,
    feeText: feeText(Number(svc.data?.base_price ?? 0)),
    days: settings.sourcing_days_ar,
    showFactory: settings.sourcing_show_factory,
    serviceName: svc.data?.name_ar ?? "",
  });
  return htmlToPdf(html, { footerHtml: SOURCING_FOOTER, marginTop: "8mm", marginBottom: "13mm" });
}

type SendResult = { ok: boolean; reason?: string; viaTemplate?: boolean };

/**
 * PDF + short text + buttons in ONE WhatsApp message. If the 24h window is closed, sends the notice
 * template instead; its «تفاصيل الطلب» button brings the customer back and the PDF is sent then (src:view).
 */
async function sendPdfMessage(r: SourcingRequest, mode: "request" | "report", text: string, buttons: Btn[]): Promise<SendResult> {
  const [cust, conv] = await Promise.all([
    db().from("customers").select("wa_id").eq("id", r.customer_id).single(),
    db().from("conversations").select("id").eq("customer_id", r.customer_id).maybeSingle(),
  ]);
  const to = cust.data?.wa_id as string;
  const filename = sourcingPdfName(r, mode);
  try {
    const pdf = await buildSourcingPdf(r, mode);
    const mediaId = await wa.uploadMedia(pdf, "application/pdf", filename);
    const res = await wa.buttons(to, text, buttons, { mediaId, filename });
    if (conv.data) await logOutbound(conv.data.id, res.messages?.[0]?.id, "interactive", `📄 ${filename}\n${text}`);
    return { ok: true };
  } catch (e) {
    const code = e instanceof WaApiError ? e.code : undefined;
    const template = process.env.CUSTOMER_NOTICE_TEMPLATE;
    if (template && (code === 131047 || code === 131026)) {
      try {
        const res = await wa.template(to, template, "ar", [r.code, flatParam(text)], [SRC_IDS.view(r.id), "act:my_orders"]);
        if (conv.data) await logOutbound(conv.data.id, res.messages?.[0]?.id, "template", text);
        return { ok: true, viaTemplate: true };
      } catch (e2) { console.warn("[sourcing] template fallback failed", e2 instanceof WaApiError ? e2.code : e2); }
    }
    console.error("[sourcing] PDF message failed", code ?? e);
    return {
      ok: false,
      reason: code === 131047 ? "مرّ أكثر من 24 ساعة على آخر رسالة من العميل، وقالب الإشعار غير مفعّل بعد"
        : code === 131030 ? "رقم العميل غير مضاف لقائمة الأرقام المسموح بها في الرقم التجريبي"
        : "تعذّر إنشاء أو إرسال ملف PDF",
    };
  }
}

// ---------------------------------------------------------------- customer form

export type SourcingInput = {
  service_key: string;
  client_name: string; client_email?: string; client_location?: string;
  products: { name: string; description: string; photos: string[]; quantity: string; budget?: string }[];
  customization?: string; quality?: string; delivery_time?: string; notes?: string;
  samples?: boolean | null; samples_count?: number | string | null; other_notes?: string;
};

function validate(input: SourcingInput, customerId: string): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  if (!isSourcingService(input.service_key)) return { ok: false, error: "يرجى اختيار نوع الخدمة" };
  const name = clip(input.client_name, 80);
  if (name.length < 3) return { ok: false, error: "يرجى كتابة اسم العميل" };
  const email = clip(input.client_email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "البريد الإلكتروني غير صحيح" };
  if (!Array.isArray(input.products) || !input.products.length) return { ok: false, error: "يرجى إضافة منتج واحد على الأقل" };
  if (input.products.length > MAX_PRODUCTS) return { ok: false, error: `الحد الأقصى ${MAX_PRODUCTS} منتجات في الطلب الواحد` };
  const products: SourcingProduct[] = [];
  for (const [i, p] of input.products.entries()) {
    const label = input.products.length > 1 ? ` (المنتج ${i + 1})` : "";
    const pn = clip(p?.name, 120), desc = clip(p?.description, 1000), qty = clip(p?.quantity, 60);
    if (pn.length < 2) return { ok: false, error: `يرجى كتابة اسم المنتج${label}` };
    if (desc.length < 5) return { ok: false, error: `يرجى كتابة وصف مختصر للمنتج${label}` };
    if (!qty) return { ok: false, error: `يرجى كتابة الكمية التقريبية${label}` };
    const photos = (Array.isArray(p.photos) ? p.photos : []).filter((x) => typeof x === "string" && x.startsWith(`${customerId}/`)).slice(0, MAX_SOURCING_PHOTOS);
    products.push({ name: pn, description: desc, photos, quantity: qty, budget: clip(p.budget, 60) });
  }
  const samples = input.samples === true ? true : input.samples === false ? false : null;
  const count = samples ? Math.min(999, Math.max(1, Math.floor(Number(input.samples_count) || 1))) : null;
  return {
    ok: true,
    row: {
      service_key: input.service_key,
      client_name: name, client_email: email || null, client_location: opt(input.client_location, 80),
      products,
      customization: input.customization === "yes" || input.customization === "no" ? input.customization : null,
      quality: ["low", "medium", "high"].includes(String(input.quality)) ? input.quality : null,
      delivery_time: opt(input.delivery_time, 80), notes: opt(input.notes, 1000),
      samples, samples_count: count, other_notes: opt(input.other_notes, 1000),
    },
  };
}

/** Creates the search-fee order silently (the PDF message carries the pay button). */
async function createFeeOrder(r: SourcingRequest) {
  const [settings, svc, stages] = await Promise.all([
    getShippingSettings(),
    db().from("services").select("name_ar, base_price").eq("key", r.service_key).single(),
    listStages("service"),
  ]);
  const base = Number(svc.data?.base_price ?? 0);
  const vat = r2((base * settings.vat_rate) / 100);
  const ins = await db().from("orders").insert({
    customer_id: r.customer_id, service_key: r.service_key, track: "service",
    stage: stages[0]?.key ?? null, stage_at: new Date().toISOString(), status: "awaiting_payment",
    title: `رسوم ${svc.data?.name_ar ?? "البحث عن مصنع"} — ${r.code}`.slice(0, 200),
    base_amount: base, vat_rate: settings.vat_rate, vat_amount: vat, total_amount: r2(base + vat),
  }).select("id, code, total_amount").single();
  if (ins.error) throw ins.error;
  await db().from("order_events").insert({ order_id: ins.data.id, to_status: "awaiting_payment", to_stage: stages[0]?.key, actor: r.customer_id });
  await db().from("sourcing_requests").update({ order_id: ins.data.id }).eq("id", r.id);
  return ins.data as { id: string; code: string; total_amount: number };
}

/** Web form submit (new request, or an edit of one that is not reported yet). */
export async function submitSourcing(customerId: string, phone: string, input: SourcingInput, editId?: string):
  Promise<{ ok: true; code: string; id: string } | { ok: false; error: string }> {
  const v = validate(input, customerId);
  if (!v.ok) return v;

  let req: SourcingRequest;
  if (editId) {
    const old = await getSourcing(editId);
    if (!old || old.customer_id !== customerId) return { ok: false, error: "الطلب غير موجود" };
    if (!["submitted", "in_progress"].includes(old.status)) return { ok: false, error: "لا يمكن تعديل الطلب بعد إرسال التقرير" };
    // The fee is fixed once paid: keep the service if the fee order exists
    if (old.order_id) v.row.service_key = old.service_key;
    const up = await db().from("sourcing_requests").update({ ...v.row, client_phone: phone }).eq("id", editId).select("*").single();
    if (up.error) throw up.error;
    req = up.data as SourcingRequest;
  } else {
    const ins = await db().from("sourcing_requests").insert({ ...v.row, customer_id: customerId, client_phone: phone }).select("*").single();
    if (ins.error) throw ins.error;
    req = ins.data as SourcingRequest;
  }
  await audit(customerId, editId ? "sourcing.updated" : "sourcing.submitted", "sourcing_requests", req.id, { code: req.code });
  if (!req.order_id) req.order_id = (await createFeeOrder(req)).id;
  return { ok: true, code: req.code, id: req.id };
}

/** After the HTTP response: the request PDF on WhatsApp with the pay / edit buttons. */
export async function sendRequestPdf(id: string) {
  const r = await getSourcing(id);
  if (!r) return;
  const o = r.order_id ? (await db().from("orders").select("id, status, total_amount").eq("id", r.order_id).single()).data : null;
  const unpaid = o?.status === "awaiting_payment";
  const text = [
    `🔎 *طلب دراسة وتوريد المنتج* — ${r.code}`,
    `تم استلام طلبك، وتفاصيله كاملة في الملف المرفق.`,
    unpaid && o?.total_amount ? `\nرسوم الخدمة: *${Number(o.total_amount).toLocaleString("en-US", { minimumFractionDigits: 2 })} ريال* شامل الضريبة.\nنبدأ البحث فور تأكيد التحويل.` : `\nفريقنا يعمل على طلبك، وسيصلك التقرير خلال المدة المحددة.`,
  ].join("\n");
  const buttons: Btn[] = unpaid && o
    ? [{ id: `order:${o.id}`, title: "دفع رسوم الخدمة" }, { id: SRC_IDS.edit(r.id), title: "تعديل الطلب" }, { id: "act:human", title: "التحدث مع موظف" }]
    : [{ id: SRC_IDS.edit(r.id), title: "تعديل الطلب" }, { id: "act:my_orders", title: "طلباتي" }, { id: "act:human", title: "التحدث مع موظف" }];
  const res = await sendPdfMessage(r, "request", text, buttons);
  if (!res.ok) { // last resort: text with the same buttons
    const cust = (await db().from("customers").select("wa_id").eq("id", r.customer_id).single()).data;
    if (cust) await wa.buttons(cust.wa_id, text.replace("في الملف المرفق", "محفوظة لدينا"), buttons).catch(() => {});
  }
}

// ---------------------------------------------------------------- payment → work starts

/** Called after the fee order is paid (payments.afterPaid). */
export async function onSourcingFeePaid(orderId: string) {
  const r = (await db().from("sourcing_requests").select("*").eq("order_id", orderId).maybeSingle()).data as SourcingRequest | null;
  if (!r || r.status !== "submitted") return;
  await db().from("sourcing_requests").update({ status: "in_progress" }).eq("id", r.id);
  const products = r.products.map((p) => p.name).join("، ");
  await createTask({
    customer_id: r.customer_id, type: "sourcing_request", sourcing_id: r.id, order_id: orderId, due_hours: 24 * 7,
    title: `دراسة توريد ${r.code}: ${products} — ${r.client_name ?? ""}`,
    alert: { text: `تم دفع رسوم البحث ✅\nالطلب: ${r.code}\nالمنتج: ${products}\nالعميل: ${r.client_name ?? ""}` },
  });
}

// ---------------------------------------------------------------- staff report

export type ReportInput = {
  suppliers: Supplier[];
  recommended: number | null; recommendation_reason?: string; total_estimated?: string; recommendation_notes?: string;
};

export async function saveReport(id: string, input: ReportInput, staffId: string) {
  const suppliers = [0, 1, 2].map((i) => {
    const s = input.suppliers?.[i] ?? {};
    const out: Supplier = {};
    for (const f of SUPPLIER_FIELDS) { const v = clip(s[f.key], f.key === "notes" ? 300 : 120); if (v) out[f.key] = v; }
    return out;
  });
  while (suppliers.length && !Object.keys(suppliers[suppliers.length - 1]).length) suppliers.pop();
  const rec = Number(input.recommended);
  const up = await db().from("sourcing_requests").update({
    suppliers,
    recommended: rec >= 1 && rec <= 3 && suppliers[rec - 1] ? rec : null,
    recommendation_reason: opt(input.recommendation_reason, 1000),
    total_estimated: opt(input.total_estimated, 120),
    recommendation_notes: opt(input.recommendation_notes, 1000),
    prepared_by: staffId,
  }).eq("id", id);
  if (up.error) throw up.error;
}

export async function sendReport(id: string, staffId: string): Promise<{ ok: boolean; error?: string; viaTemplate?: boolean }> {
  const r = await getSourcing(id);
  if (!r) return { ok: false, error: "الطلب غير موجود" };
  if (!r.suppliers.some((s) => s.factory_name)) return { ok: false, error: "يرجى تعبئة بيانات مورد واحد على الأقل (اسم المصنع)" };
  if (!r.recommended) return { ok: false, error: "يرجى اختيار المورد الموصى به" };
  if (["approved", "closed", "cancelled"].includes(r.status)) return { ok: false, error: "تم اعتماد هذا التقرير أو إغلاقه" };

  const now = new Date().toISOString();
  const up = await db().from("sourcing_requests").update({ status: "report_sent", report_sent_at: now, prepared_by: staffId }).eq("id", id).select("*").single();
  if (up.error) throw up.error;
  const req = up.data as SourcingRequest;
  const res = await sendPdfMessage(req, "report", [
    `📊 *تقرير دراسة التوريد جاهز* — ${r.code}`,
    `أرفقنا لك التقرير كاملاً: الموردون المرشحون والمقارنة والتوصية النهائية.`,
    ``,
    `بعد مراجعة التقرير اضغط «اعتماد التقرير» 👇`,
  ].join("\n"), [
    { id: SRC_IDS.approve(r.id), title: "اعتماد التقرير" },
    { id: SRC_IDS.samples(r.id), title: "طلب عينات" },
    { id: "act:human", title: "التحدث مع موظف" },
  ]);
  if (!res.ok) {
    await db().from("sourcing_requests").update({ status: r.status, report_sent_at: r.report_sent_at }).eq("id", id);
    return { ok: false, error: res.reason };
  }
  await audit(staffId, "sourcing.report_sent", "sourcing_requests", id, { code: r.code });
  // Fee order → next stage (completed) silently; the report itself is the update
  if (r.order_id) {
    const stages = await listStages("service");
    const last = stages[stages.length - 1];
    const o = (await db().from("orders").select("status").eq("id", r.order_id).single()).data;
    if (last && o && o.status !== "awaiting_payment" && o.status !== "cancelled") {
      await db().from("orders").update({ stage: last.key, stage_at: now, status: "completed" }).eq("id", r.order_id);
      await db().from("order_events").insert({ order_id: r.order_id, to_status: "completed", to_stage: last.key, actor: staffId, note: "تم إرسال تقرير التوريد" });
    }
  }
  await db().from("tasks").update({ status: "done", done_at: now, done_by: staffId })
    .eq("sourcing_id", id).eq("type", "sourcing_request").in("status", ["open", "in_progress"]);
  return { ok: true, viaTemplate: res.viaTemplate };
}

// ---------------------------------------------------------------- customer buttons on WhatsApp

type Ctx = { customerId: string; name: string | null; say: (text: string, buttons?: Btn[] | null) => Promise<unknown> };

async function owned(id: string, customerId: string) {
  const r = await getSourcing(id);
  return r && r.customer_id === customerId ? r : null;
}

/** «اعتماد التقرير» → section 6 is signed, then offer the integrated service (5%, search fee deducted). */
export async function approveReport(id: string, ctx: Ctx) {
  const r = await owned(id, ctx.customerId);
  if (!r) return ctx.say("لم نجد هذا الطلب على حسابك.");
  if (r.status === "report_sent") {
    await db().from("sourcing_requests").update({
      status: "approved", approved_at: new Date().toISOString(), approved_name: r.client_name ?? ctx.name,
    }).eq("id", id);
    await audit(ctx.customerId, "sourcing.approved", "sourcing_requests", id, { code: r.code });
  } else if (r.status !== "approved") {
    return ctx.say(`التقرير ${r.code} غير جاهز للاعتماد حالياً.`, [{ id: SRC_IDS.view(id), title: "عرض الطلب" }, { id: "act:human", title: "التحدث مع موظف" }]);
  }
  const { commission } = await sourcingServices();
  const fee = r.order_id ? (await db().from("orders").select("base_amount").eq("id", r.order_id).single()).data?.base_amount : null;
  return ctx.say([
    `✅ *تم اعتماد التقرير* — ${r.code}`,
    `شكراً لك، تم تسجيل اعتمادك للتقرير بتاريخ اليوم.`,
    ``,
    `هل تريد أن نكمل معك *الخدمة المتكاملة*؟`,
    `نتفاوض مع المصنع، ونتابع الإنتاج والجودة، ونشحن البضاعة حتى باب منزلك.`,
    `الرسوم: *${commission}%* من قيمة الطلب${fee ? `، وتُخصم منها رسوم البحث (${Number(fee).toLocaleString("en-US")} ريال) بالكامل` : ""}.`,
  ].join("\n"), [
    { id: SRC_IDS.integrated(id), title: "نعم، أكمل معنا" },
    { id: SRC_IDS.samples(id), title: "طلب عينات أولاً" },
    { id: "act:menu", title: "لا، شكراً" },
  ]);
}

async function followUp(r: SourcingRequest, step: "integrated" | "samples") {
  const dup = r.next_step === step;
  await db().from("sourcing_requests").update({ next_step: step }).eq("id", r.id);
  if (!dup) {
    const sup = r.recommended ? r.suppliers[r.recommended - 1]?.factory_name : null;
    await createTask({
      customer_id: r.customer_id, type: "sourcing_followup", sourcing_id: r.id,
      title: `${step === "integrated" ? "العميل يريد إكمال الخدمة المتكاملة" : "طلب عينات"} — ${r.code} (${r.client_name ?? ""})`,
      alert: { text: `${step === "integrated" ? "🤝 العميل يريد إكمال الخدمة المتكاملة" : "📦 العميل يطلب عينات"}\nالطلب: ${r.code}\nالمورد الموصى به: ${sup ?? "—"}\nالعميل: ${r.client_name ?? ""}` },
    });
  }
}

export async function chooseIntegrated(id: string, ctx: Ctx) {
  const r = await owned(id, ctx.customerId);
  if (!r) return ctx.say("لم نجد هذا الطلب على حسابك.");
  if (!r.approved_at) return approveReport(id, ctx);
  await followUp(r, "integrated");
  return ctx.say([
    `🤝 *ممتاز!* تم تسجيل طلبك لإكمال الخدمة المتكاملة — ${r.code}`,
    `سيتواصل معك فريق التوريد خلال 24 ساعة لتأكيد الكميات والتفاوض مع المصنع وترتيب الدفعة الأولى.`,
  ].join("\n"), [{ id: "act:my_orders", title: "طلباتي" }, { id: "act:human", title: "التحدث مع موظف" }, { id: "act:menu", title: "القائمة الرئيسية" }]);
}

export async function requestSamples(id: string, ctx: Ctx) {
  const r = await owned(id, ctx.customerId);
  if (!r) return ctx.say("لم نجد هذا الطلب على حسابك.");
  if (!["report_sent", "approved"].includes(r.status)) return ctx.say("يمكن طلب العينات بعد وصول التقرير.");
  await followUp(r, "samples");
  return ctx.say([
    `📦 تم تسجيل طلب العينات — ${r.code}`,
    `سيتواصل معك فريقنا لتأكيد عدد العينات وتكلفتها وطريقة شحنها.`,
  ].join("\n"), [
    ...(r.approved_at ? [] : [{ id: SRC_IDS.approve(id), title: "اعتماد التقرير" }]),
    { id: "act:human", title: "التحدث مع موظف" }, { id: "act:menu", title: "القائمة الرئيسية" },
  ]);
}

/** Resend the latest PDF (request, or the report once it is sent). */
export async function viewSourcing(id: string, ctx: Ctx) {
  const r = await owned(id, ctx.customerId);
  if (!r) return ctx.say("لم نجد هذا الطلب على حسابك.");
  if (["report_sent", "approved", "closed"].includes(r.status) && r.report_sent_at) {
    const res = await sendPdfMessage(r, "report", `📊 تقرير دراسة التوريد — ${r.code}`, r.approved_at
      ? [{ id: SRC_IDS.integrated(id), title: "إكمال الخدمة معنا" }, { id: SRC_IDS.samples(id), title: "طلب عينات" }, { id: "act:human", title: "التحدث مع موظف" }]
      : [{ id: SRC_IDS.approve(id), title: "اعتماد التقرير" }, { id: SRC_IDS.samples(id), title: "طلب عينات" }, { id: "act:human", title: "التحدث مع موظف" }]);
    if (!res.ok) return ctx.say("تعذّر إرسال التقرير الآن، يرجى المحاولة بعد قليل.");
    return;
  }
  return sendRequestPdf(id);
}
