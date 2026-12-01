import { randomUUID } from "node:crypto";
import { db } from "../supabase";
import { wa } from "../whatsapp/send";
import { fetchMedia } from "../whatsapp/media";
import { audit, logOutbound, setState, type Conversation, type Customer } from "../bot/repo";
import { createTask } from "../bot/tasks";
import { publicBaseUrl } from "../env";
import { listStages, messageCustomer, setStage, type Order } from "./orders";
import { payButtons } from "./bank";
export { getBank, paymentInstructions, payButtons } from "./bank";

const BUCKET = "payment-receipts";
const RECEIPT_WAIT_MS = 24 * 3600_000;
const sar = (n: unknown) => Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MIME_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** True when the order is in the first stage of its track (= waiting for payment). */
export async function isAwaitingPayment(o: Pick<Order, "status" | "stage" | "track">) {
  if (o.status === "awaiting_payment") return true;
  const stages = await listStages(o.track);
  return !!o.stage && o.stage === stages[0]?.key && o.status !== "cancelled";
}

async function ownedOrder(orderId: string, customerId: string) {
  const r = await db().from("orders").select("*").eq("id", orderId).maybeSingle();
  return r.data && r.data.customer_id === customerId ? (r.data as Order) : null;
}

async function say(customer: Customer, conv: Conversation, text: string, buttons?: { id: string; title: string }[]) {
  const r = buttons ? await wa.buttons(customer.wa_id, text, buttons) : await wa.text(customer.wa_id, text);
  await logOutbound(conv.id, r.messages?.[0]?.id, buttons ? "interactive" : "text", text);
}

/** Customer tapped «رفع إيصال التحويل». */
export async function startReceipt(customer: Customer, conv: Conversation, orderId: string) {
  const o = await ownedOrder(orderId, customer.id);
  if (!o) return say(customer, conv, "لم نجد هذا الطلب على حسابك.");
  if (!(await isAwaitingPayment(o))) {
    return say(customer, conv, `الطلب ${o.code} ليس بانتظار الدفع حالياً.`, [{ id: `order:${o.id}`, title: "تفاصيل الطلب" }, { id: "act:my_orders", title: "طلباتي" }]);
  }
  conv.state = { ...conv.state, awaiting_receipt: { order_id: o.id, until: new Date(Date.now() + RECEIPT_WAIT_MS).toISOString() } };
  delete conv.state.receipt_candidate;
  await setState(conv.id, conv.state);
  return say(customer, conv, `📎 أرسل الآن صورة إيصال التحويل (صورة أو ملف PDF) للطلب *${o.code}*.`);
}

type Media = { id: string; mime_type?: string };

/**
 * A customer sent an image / PDF. Returns true if it was handled as a payment receipt
 * (or we asked whether it is one), false to let the normal flow continue.
 */
export async function handleReceiptMedia(customer: Customer, conv: Conversation, media: Media): Promise<boolean> {
  const waiting = conv.state.awaiting_receipt as { order_id: string; until: string } | undefined;
  if (waiting && new Date(waiting.until) > new Date()) {
    await saveReceipt(customer, conv, waiting.order_id, media);
    return true;
  }
  // No receipt expected: if the customer has orders waiting for payment, ask before treating it as one
  const awaiting = await db().from("orders").select("id, code").eq("customer_id", customer.id).eq("status", "awaiting_payment").order("created_at", { ascending: false }).limit(2);
  if (!awaiting.data?.length) return false;
  conv.state = { ...conv.state, receipt_candidate: { ...media, until: new Date(Date.now() + RECEIPT_WAIT_MS).toISOString() } };
  await setState(conv.id, conv.state);
  await say(customer, conv, "هل هذه صورة إيصال تحويل لأحد طلباتك؟", [
    ...awaiting.data.map((o) => ({ id: `payrc:${o.id}`, title: `إيصال ${o.code}`.slice(0, 20) })),
    { id: "payrc:no", title: "لا" },
  ]);
  return true;
}

/** Customer confirmed that the image they sent is the receipt for an order. */
export async function confirmCandidate(customer: Customer, conv: Conversation, choice: string) {
  const cand = conv.state.receipt_candidate as (Media & { until: string }) | undefined;
  delete conv.state.receipt_candidate;
  await setState(conv.id, conv.state);
  if (choice === "no") return say(customer, conv, "حسناً 👍 كيف يمكننا مساعدتك؟", [{ id: "act:menu", title: "القائمة الرئيسية" }, { id: "act:my_orders", title: "طلباتي" }]);
  if (!cand || new Date(cand.until) < new Date()) return startReceipt(customer, conv, choice);
  return saveReceipt(customer, conv, choice, cand);
}

async function saveReceipt(customer: Customer, conv: Conversation, orderId: string, media: Media) {
  delete conv.state.awaiting_receipt;
  delete conv.state.receipt_candidate;
  await setState(conv.id, conv.state);

  const o = await ownedOrder(orderId, customer.id);
  if (!o) return say(customer, conv, "لم نجد هذا الطلب على حسابك.");

  let file: { buffer: Buffer; mime: string };
  try {
    file = await fetchMedia(media.id);
  } catch (err) {
    console.error("[payments] receipt download failed", err);
    return say(customer, conv, "تعذّر استلام الملف، يرجى إرساله مرة أخرى.", payButtons(o.id));
  }
  const mime = (file.mime.split(";")[0] || "").trim();
  if (!MIME_OK.test(mime)) return say(customer, conv, "يرجى إرسال الإيصال كصورة أو ملف PDF.", payButtons(o.id));
  if (file.buffer.length > 10 * 1024 * 1024) return say(customer, conv, "حجم الملف كبير، يرجى إرسال صورة أصغر.", payButtons(o.id));

  const ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1].replace("jpeg", "jpg");
  const path = `${customer.id}/${o.id}/${randomUUID()}.${ext}`;
  const up = await db().storage.from(BUCKET).upload(path, file.buffer, { contentType: mime });
  if (up.error) {
    console.error("[payments] upload failed", up.error);
    return say(customer, conv, "تعذّر حفظ الإيصال، يرجى المحاولة مرة أخرى.", payButtons(o.id));
  }

  const pay = await db().from("payments").insert({
    order_id: o.id, gateway: "bank_transfer", method: "bank_transfer", amount: o.total_amount ?? 0,
    status: "pending_review", receipt_path: path, receipt_mime: mime, source: "whatsapp",
  }).select("id").single();
  if (pay.error) throw pay.error;
  await db().from("order_events").insert({ order_id: o.id, from_status: o.status, to_status: o.status, actor: "bot", note: "أرسل العميل إيصال التحويل" });
  await audit(customer.id, "payment.receipt", "payments", pay.data.id, { order: o.code });

  await say(customer, conv,
    `✅ استلمنا إيصال التحويل للطلب *${o.code}*.\nسيراجعه فريقنا ويؤكد لك الدفع في أقرب وقت.`,
    [{ id: `order:${o.id}`, title: "تفاصيل الطلب" }, { id: "act:my_orders", title: "طلباتي" }, { id: "act:menu", title: "القائمة الرئيسية" }]);

  // Staff alert with the full order details + the receipt image
  const signed = mime.startsWith("image/") ? (await db().storage.from(BUCKET).createSignedUrl(path, 3600)).data?.signedUrl : undefined;
  const base = publicBaseUrl();
  const details = [
    `💰 *تم رفع إيصال تحويل*`,
    `العميل: ${customer.full_name ?? "—"} (${customer.code})`,
    `الجوال: +${customer.wa_id}`,
    `الطلب: ${o.code}`,
    o.title ? `التفاصيل: ${o.title}` : null,
    `المبلغ المطلوب: ${sar(o.total_amount)} ريال`,
    base ? `\nللتأكيد: ${base}/admin/orders/${o.id}` : null,
  ].filter((x) => x !== null).join("\n");
  await createTask({
    customer_id: customer.id, order_id: o.id, type: "payment_review", due_hours: 4,
    title: `مراجعة تحويل ${o.code} — ${customer.full_name ?? customer.code} — ${sar(o.total_amount)} ريال`,
    alert: { text: details, imageUrl: signed },
  });
}

/** Staff confirmed the transfer → order moves to the next stage (customer notified). */
export async function confirmPayment(paymentId: string, staffId: string, note?: string) {
  const p = await db().from("payments").select("*").eq("id", paymentId).single();
  if (p.error) throw p.error;
  if (p.data.status === "paid") return { ok: false as const, error: "الدفع مؤكد مسبقاً" };
  const now = new Date().toISOString();
  await db().from("payments").update({ status: "paid", paid_at: now, reviewed_by: staffId, reviewed_at: now, note: note ?? null }).eq("id", paymentId);
  return afterPaid(p.data.order_id, staffId, note);
}

/** Staff records a payment that arrived without a receipt on WhatsApp. */
export async function recordManualPayment(orderId: string, staffId: string, amount: number, note?: string) {
  const now = new Date().toISOString();
  const r = await db().from("payments").insert({
    order_id: orderId, gateway: "bank_transfer", method: "bank_transfer", amount, status: "paid", paid_at: now,
    source: "staff", reviewed_by: staffId, reviewed_at: now, note: note ?? null,
  });
  if (r.error) throw r.error;
  return afterPaid(orderId, staffId, note);
}

async function afterPaid(orderId: string, staffId: string, note?: string) {
  const o = (await db().from("orders").select("*").eq("id", orderId).single()).data as Order;
  await db().from("orders").update({ paid_at: new Date().toISOString() }).eq("id", orderId);
  await db().from("tasks").update({ status: "done", done_at: new Date().toISOString(), done_by: staffId })
    .eq("order_id", orderId).eq("type", "payment_review").in("status", ["open", "in_progress"]);
  await audit(staffId, "payment.confirmed", "orders", orderId, { code: o.code });
  // Sourcing search fee → the study starts (task for the sourcing team)
  try { await (await import("../sourcing/service")).onSourcingFeePaid(orderId); }
  catch (e) { console.error("[sourcing] after payment failed", e); }

  // Next active stage after the current one (awaiting payment → next)
  const stages = await listStages(o.track);
  const idx = stages.findIndex((s) => s.key === o.stage);
  const next = stages[idx + 1];
  if (!next || o.status === "cancelled") return { ok: true as const, notified: null as boolean | null, moved: false };
  const r = await setStage(orderId, next.key, staffId, { note });
  return r.ok ? { ok: true as const, notified: r.notified, reason: r.reason, moved: true, stage: next.name_ar } : { ok: true as const, notified: null, moved: false };
}

/** Staff rejected the receipt → customer asked to send it again. */
export async function rejectPayment(paymentId: string, staffId: string, reason: string) {
  const p = await db().from("payments").select("*, orders(id, code, customer_id)").eq("id", paymentId).single();
  if (p.error) throw p.error;
  if (p.data.status !== "pending_review") return { ok: false as const, error: "تمت مراجعة هذا الإيصال مسبقاً" };
  const now = new Date().toISOString();
  await db().from("payments").update({ status: "rejected", reviewed_by: staffId, reviewed_at: now, reject_reason: reason || null }).eq("id", paymentId);
  const o = p.data.orders as { id: string; code: string; customer_id: string };
  await db().from("tasks").update({ status: "done", done_at: now, done_by: staffId })
    .eq("order_id", o.id).eq("type", "payment_review").in("status", ["open", "in_progress"]);
  await db().from("order_events").insert({ order_id: o.id, actor: staffId, note: `رُفض إيصال التحويل${reason ? `: ${reason}` : ""}` });
  await audit(staffId, "payment.rejected", "payments", paymentId, { reason });
  const sent = await messageCustomer(o.customer_id,
    `⚠️ لم نتمكن من تأكيد التحويل للطلب *${o.code}*.${reason ? `\nالسبب: ${reason}` : ""}\n\nيمكنك إرسال إيصال آخر، أو التحدث مع موظف.`,
    payButtons(o.id), { ref: o.code, detailsPayload: `order:${o.id}` });
  return { ok: true as const, notified: sent.ok, reason: sent.reason };
}

/** Short-lived links for the panel. */
export async function receiptUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const r = await db().storage.from(BUCKET).createSignedUrls(paths, 3600);
  return new Map((r.data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl as string]));
}
