import { publicBaseUrl } from "../env";
import { issueFormToken } from "../forms/tokens";
import { db } from "../supabase";
import { wa } from "../whatsapp/send";
import { saveLead } from "./lead";
import { NAV_BUTTONS } from "./menu";
import { QUOTE_LINK_TTL_MIN, say } from "./quotes";
import { audit, getOrCreateConversation, logOutbound, type Conversation, type Customer } from "./repo";
import { createTask } from "./tasks";

/** Web development & automation: no full registration — just name (+ WhatsApp number) and a description. */
export const TECH_SERVICES = {
  web_dev: { icon: "🌐", name: "تصميم وبرمجة المواقع", hint: "مثال: موقع لشركتي فيه تعريف بالخدمات ونموذج تواصل، أو متجر إلكتروني لبيع منتجاتي مع الدفع الإلكتروني…" },
  automation: { icon: "🤖", name: "الأتمتة والبوتات الذكية", hint: "مثال: بوت واتساب يرد على العملاء ويستقبل الطلبات، أو ربط متجري بالفواتير وجداول البيانات تلقائياً…" },
} as const;
export type TechKey = keyof typeof TECH_SERVICES;
export const isTechService = (k: string): k is TechKey => k in TECH_SERVICES;

/** Sends the short request form link (name + what they need). */
export async function sendTechLink(customer: Customer, conv: Conversation, key: TechKey) {
  const base = publicBaseUrl();
  const s = TECH_SERVICES[key];
  if (!base) return say(customer, conv, `لطلب خدمة *${s.name}* يمكنك التحدث مع موظف مباشرة.`, [NAV_BUTTONS[2], NAV_BUTTONS[0]]);
  const token = await issueFormToken(customer.id, "tech", QUOTE_LINK_TTL_MIN);
  const url = `${base}/tech?t=${token}&s=${key}`;
  const body = [
    `${s.icon} *${s.name}*`,
    "",
    "اكتب لنا اسمك وفكرتك باختصار في نموذج قصير (أقل من دقيقة) ⏱️",
    "لا تحتاج إلى تسجيل أي بيانات أخرى، وسيتواصل معك فريقنا لعرض السعر ✅",
    "",
    "اضغط الزر 👇",
  ].join("\n");
  try {
    const r = await wa.ctaUrl(customer.wa_id, body, "اكتب طلبك", url, "الرابط صالح لمدة 24 ساعة");
    await logOutbound(conv.id, r.messages?.[0]?.id, "interactive", `${body}\n[زر: نموذج طلب ${s.name}]`);
  } catch {
    await say(customer, conv, `${body}\n\n${url}`, null);
  }
}

export type TechInput = { service_key?: unknown; name?: unknown; details?: unknown };

/** Form submit: save the name, open a task for the tech department, confirm on WhatsApp. */
export async function submitTechRequest(customerId: string, input: TechInput) {
  const key = String(input.service_key ?? "");
  if (!isTechService(key)) return { ok: false as const, error: "اختر الخدمة المطلوبة" };
  const details = String(input.details ?? "").replace(/\r/g, "").trim();
  if (details.length < 10) return { ok: false as const, error: "اكتب المطلوب بشكل أوضح (10 أحرف على الأقل)" };
  if (details.length > 3000) return { ok: false as const, error: "الوصف طويل جداً — اختصره من فضلك" };

  const lead = await saveLead(customerId, String(input.name ?? ""));
  if (!lead.ok) return lead;

  const cust = (await db().from("customers").select("*").eq("id", customerId).single()).data as Customer | null;
  if (!cust) return { ok: false as const, error: "expired" };
  const s = TECH_SERVICES[key];
  const who = cust.full_name ?? lead.name;

  await createTask({
    customer_id: cust.id, type: "service_request", department: "tech",
    title: `طلب خدمة «${s.name}» [${key}] من ${who}`,
    details,
    alert: { text: `طلب خدمة «${s.name}» من ${who}\n📝 ${details.length > 400 ? `${details.slice(0, 400)}…` : details}` },
  });
  await audit(cust.id, "service.requested", "tasks", undefined, { key, name: s.name, via: "tech_form" });

  const conv = await getOrCreateConversation(cust.id);
  await say(cust, conv, [
    `✅ تم استلام طلبك لخدمة *${s.name}*`,
    "",
    `📝 *طلبك:* ${details.length > 300 ? `${details.slice(0, 300)}…` : details}`,
    "",
    "سيتواصل معك أحد أعضاء فريقنا خلال 24 ساعة لمناقشة التفاصيل وتقديم عرض السعر 🤝",
  ].join("\n"), [NAV_BUTTONS[0], NAV_BUTTONS[2]]);
  return { ok: true as const };
}
