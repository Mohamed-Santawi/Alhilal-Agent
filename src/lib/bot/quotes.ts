import { publicBaseUrl } from "../env";
import { issueFormToken } from "../forms/tokens";
import { db } from "../supabase";
import { getQuote } from "../shipping/repo";
import { wa } from "../whatsapp/send";
import { audit, logOutbound, setState, type Conversation, type Customer } from "./repo";
import { createTask } from "./tasks";
import { createOrderFromQuote, customerOpenQuotesList, customerOrdersList, orderDetailText, quoteDetail } from "../orders/orders";
import { GROUP_DEPARTMENT, NAV_BUTTONS, sendMainMenu, type GroupKey } from "./menu";

export const QUOTE_LINK_TTL_MIN = 24 * 60; // calculator link: reusable for a day
export const QUOTE_IDS = {
  open: "act:quote",
  again: "quote:new",
  proceed: (quoteId: string) => `quote:go:${quoteId}`,
};

type Btn = { id: string; title: string };
/** Text with "where next?" buttons (pass null for a plain text when another message follows). */
export async function say(customer: Customer, conv: Conversation, text: string, buttons: Btn[] | null = NAV_BUTTONS) {
  const r = buttons && text.length <= 1000 ? await wa.buttons(customer.wa_id, text, buttons) : await wa.text(customer.wa_id, text);
  await logOutbound(conv.id, r.messages?.[0]?.id, buttons ? "interactive" : "text", text);
}

/** Sends the shipping price calculator as an "open" button. No registration needed. */
export async function sendQuoteLink(customer: Customer, conv: Conversation) {
  const base = publicBaseUrl();
  if (!base) return say(customer, conv, "حاسبة الأسعار غير متاحة حالياً، ويمكنك التحدث مع موظف.");
  const token = await issueFormToken(customer.id, "quote", QUOTE_LINK_TTL_MIN);
  const body = [
    "🧮 *حاسبة أسعار الشحن*",
    "",
    "اختر طريقة الشحن (جوي أو بحري)، وأدخل بيانات منتجاتك وصورها ومدينة التوصيل:",
    "• الجوي والبحري الجزئي: يظهر لك السعر فوراً.",
    "• الحاوية الكاملة: يرسل لك فريقنا عرض السعر خلال 24 ساعة.",
  ].join("\n");
  try {
    const r = await wa.ctaUrl(customer.wa_id, body, "افتح الحاسبة", link(base, token), "الرابط صالح لمدة 24 ساعة");
    await logOutbound(conv.id, r.messages?.[0]?.id, "interactive", `${body}\n[زر: افتح الحاسبة]`);
  } catch {
    await say(customer, conv, `${body}\n\n${link(base, token)}`, null); // older WhatsApp clients
  }
}
const link = (base: string, token: string) => `${base}/quote?t=${token}`;

/**
 * "إكمال الطلب" on a quote. Unregistered → remember the quote and start registration;
 * registered → accept it right away.
 */
export async function proceedWithQuote(
  customer: Customer, conv: Conversation, quoteId: string,
  startRegistration: (c: Customer, v: Conversation, intro: string) => Promise<unknown>,
) {
  const q = await getQuote(quoteId);
  if (!q || q.customer_id !== customer.id) return say(customer, conv, "التسعيرة غير موجودة. يمكنك حساب تسعيرة جديدة.", [{ id: "act:quote", title: "حاسبة أسعار الشحن" }, ...NAV_BUTTONS.slice(0, 2)]);

  if (!customer.registration_complete) {
    conv.state = { ...conv.state, pending_quote: quoteId };
    await setState(conv.id, conv.state);
    return startRegistration(customer, conv, `ممتاز 👍 لإكمال طلب الشحن بالتسعيرة *${q.code}*، نحتاج إلى تسجيل بياناتك مرة واحدة فقط.`);
  }
  return acceptQuote(customer, conv, quoteId);
}

export async function acceptQuote(customer: Customer, conv: Conversation, quoteId: string) {
  const q = await getQuote(quoteId);
  if (!q || q.customer_id !== customer.id) return;

  if (q.status === "accepted") {
    const o = await db().from("orders").select("code").eq("quote_id", q.id).maybeSingle();
    return say(customer, conv, `طلبك ${o.data?.code ?? `بالتسعيرة ${q.code}`} مستلم مسبقاً ✅ يمكنك متابعته من «طلباتي».`);
  }
  const isRequest = q.kind === "fcl" || !!(q.breakdown as { special?: boolean } | null)?.special;
  if (q.total === null) {
    return say(customer, conv, `طلبك ${q.code} قيد التسعير، وسيرسل لك فريقنا عرض السعر قريباً.`);
  }
  if (new Date(q.valid_until) < new Date()) {
    await db().from("shipping_quotes").update({ status: "expired" }).eq("id", q.id);
    if (isRequest) return say(customer, conv, `⏳ انتهت صلاحية العرض ${q.code}. يمكنك التحدث مع موظف للحصول على عرض محدّث.`);
    await say(customer, conv, `⏳ انتهت صلاحية التسعيرة ${q.code} نظراً لتغيّر الأسعار. سنرسل لك الحاسبة مرة أخرى لحساب السعر بالأسعار الحالية.`, null);
    return sendQuoteLink(customer, conv);
  }

  await db().from("shipping_quotes").update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", q.id);
  await audit(customer.id, "quote.accepted", "shipping_quotes", q.id, { code: q.code, total: q.total });
  // The order message (number, amount, "awaiting payment") is sent by createOrderFromQuote
  const { order } = await createOrderFromQuote(q.id, "bot");
  await createTask({
    customer_id: customer.id, type: "shipping_quote", quote_id: q.id,
    title: `طلب جديد ${order.code} من ${customer.full_name ?? customer.code} — ${q.code} — ${Number(q.total).toLocaleString("en-US")} ريال — تواصل مع العميل لتأكيد التفاصيل والدفع`,
  });
}

/** Registered customer picked a service: open a task for the team (so the promise below is real). */
export async function requestService(customer: Customer, conv: Conversation, key: string, name: string) {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const dup = await db().from("tasks").select("id").eq("customer_id", customer.id).eq("type", "service_request")
    .eq("status", "open").ilike("title", `%${key}%`).gte("created_at", since).limit(1);
  if (!dup.data?.length) {
    const svc = (await db().from("services").select("menu_group").eq("key", key).maybeSingle()).data;
    const department = svc ? GROUP_DEPARTMENT[svc.menu_group as GroupKey] : undefined;
    await createTask({
      customer_id: customer.id, type: "service_request", department,
      title: `طلب خدمة «${name}» [${key}] من ${customer.full_name ?? customer.code}`,
    });
    await audit(customer.id, "service.requested", "tasks", undefined, { key, name });
  }
  await say(customer, conv, [
    `✅ تم استلام طلبك لخدمة *${name}*`,
    ``,
    `سيتواصل معك أحد أعضاء فريقنا خلال 24 ساعة لمعرفة التفاصيل وتقديم عرض السعر.`,
    `رقم العميل: *${customer.code}*`,
  ].join("\n"), [NAV_BUTTONS[0], NAV_BUTTONS[2]]);
}

/** Runs after ANY registration path (Flow / web / chat): continue what the customer was doing. */
export async function onRegistered(customer: Customer) {
  const r = await db().from("conversations").select("*").eq("customer_id", customer.id).single();
  if (r.error) throw r.error;
  const conv = r.data as Conversation;
  const { pending_quote, pending_service, ...rest } = conv.state as Record<string, unknown>;

  if (pending_quote || pending_service) {
    conv.state = rest;
    await setState(conv.id, rest);
  }
  if (typeof pending_quote === "string") return acceptQuote(customer, conv, pending_quote);
  if (pending_service && typeof pending_service === "object") {
    const s = pending_service as { key: string; name: string };
    return requestService(customer, conv, s.key, s.name);
  }
  await sendMainMenu(customer.wa_id, "كيف يمكننا مساعدتك؟");
}

/** «طلباتي»: a tappable list of orders + open quotes / container requests. */
export async function sendMyOrders(customer: Customer, conv: Conversation) {
  const [orders, quotes] = await Promise.all([customerOrdersList(customer.id), customerOpenQuotesList(customer.id)]);
  if (!orders.length && !quotes.length) {
    return say(customer, conv, "لا توجد طلبات على حسابك حتى الآن.\nيمكنك البدء بحساب سعر شحنتك 👇", [
      { id: "act:quote", title: "حاسبة أسعار الشحن" }, NAV_BUTTONS[0], NAV_BUTTONS[2],
    ]);
  }
  const o = orders.slice(0, 10 - Math.min(quotes.length, 4)), q = quotes.slice(0, 10 - o.length);
  const sections = [
    ...(o.length ? [{ title: "الطلبات", rows: o }] : []),
    ...(q.length ? [{ title: "تسعيرات قيد الانتظار", rows: q }] : []),
  ];
  const text = `📋 *طلباتك*\n${o.length ? `الطلبات: ${o.length}` : ""}${o.length && q.length ? " · " : ""}${q.length ? `قيد التسعير: ${q.length}` : ""}\n\nاختر لعرض التفاصيل 👇`;
  const r = await wa.list(customer.wa_id, text, "عرض الطلبات", sections);
  return logOutbound(conv.id, r.messages?.[0]?.id, "interactive", `${text}\n${[...o, ...q].map((x) => `• ${x.title} — ${x.description}`).join("\n")}`);
}

/** Tapped a quote / container request in «طلباتي». */
export async function sendQuoteDetail(customer: Customer, conv: Conversation, quoteId: string) {
  const d = await quoteDetail(quoteId, customer.id);
  if (!d) return say(customer, conv, "لم نجد هذا الطلب على حسابك.");
  return say(customer, conv, d.text, d.buttons);
}

/** Tapped an order → details + stage path (+ bank details if unpaid), with buttons to go on. */
export async function sendOrderDetail(customer: Customer, conv: Conversation, orderId: string) {
  const text = await orderDetailText(orderId, customer.id);
  if (!text) return say(customer, conv, "لم نجد هذا الطلب على حسابك.");
  const o = await db().from("orders").select("status").eq("id", orderId).single();
  const buttons = o.data?.status === "awaiting_payment"
    ? [{ id: `pay:${orderId}`, title: "رفع إيصال التحويل" }, { id: "act:my_orders", title: "طلباتي" }, { id: "act:human", title: "التحدث مع موظف" }]
    : [{ id: "act:my_orders", title: "طلباتي" }, { id: "act:human", title: "التحدث مع موظف" }, { id: "act:menu", title: "القائمة الرئيسية" }];
  if (text.length > 1000) { // interactive body limit: send the text, then the buttons
    await say(customer, conv, text, null);
    return say(customer, conv, "اختر الخطوة التالية 👇", buttons);
  }
  return say(customer, conv, text, buttons);
}
