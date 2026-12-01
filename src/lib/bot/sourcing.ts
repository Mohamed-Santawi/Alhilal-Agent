import { publicBaseUrl } from "../env";
import { issueFormToken } from "../forms/tokens";
import { wa } from "../whatsapp/send";
import { logOutbound, type Conversation, type Customer } from "./repo";
import { NAV_BUTTONS } from "./menu";
import { QUOTE_LINK_TTL_MIN, say } from "./quotes";
import { approveReport, chooseIntegrated, getSourcing, requestSamples, sourcingServices, viewSourcing } from "../sourcing/service";

export const SOURCING_MENU_ID = "act:sourcing";

/** «البحث عن مصنع / توريد منتج» → the web form link (new request, or editing one). */
export async function sendSourcingLink(customer: Customer, conv: Conversation, editId?: string) {
  const base = publicBaseUrl();
  if (!base) return say(customer, conv, "نموذج طلب التوريد غير متاح حالياً، ويمكنك التحدث مع موظف.");
  if (editId) {
    const r = await getSourcing(editId);
    if (!r || r.customer_id !== customer.id) return say(customer, conv, "لم نجد هذا الطلب على حسابك.");
    if (!["submitted", "in_progress"].includes(r.status)) {
      return say(customer, conv, `لا يمكن تعديل الطلب ${r.code} بعد إرسال التقرير. يمكنك التحدث مع موظف لأي تعديل.`, [NAV_BUTTONS[2], NAV_BUTTONS[0]]);
    }
  }
  const token = await issueFormToken(customer.id, "sourcing", QUOTE_LINK_TTL_MIN);
  const url = `${base}/sourcing?t=${token}${editId ? `&r=${editId}` : ""}`;
  const { options, commission } = await sourcingServices();
  const body = editId
    ? "✏️ *تعديل طلب التوريد*\n\nافتح النموذج وعدّل البيانات ثم اضغط «حفظ التعديلات»، وسيصلك ملف الطلب المحدّث."
    : [
        "🔎 *البحث عن مصنع / توريد منتج*",
        "",
        "نبحث لك عن مصانع موثوقة في الصين ونرسل لك تقريراً بالمقارنة والتوصية.",
        ...options.map((o) => `• ${o.name_ar}: ${o.fee.toLocaleString("en-US")} ريال + الضريبة`),
        `• تُخصم رسوم البحث بالكامل إذا أكملت معنا الخدمة المتكاملة (${commission}%).`,
        "",
        "اضغط الزر وعبّئ بيانات المنتج 👇",
      ].join("\n");
  try {
    const r = await wa.ctaUrl(customer.wa_id, body, editId ? "تعديل الطلب" : "افتح نموذج الطلب", url, "الرابط صالح لمدة 24 ساعة");
    await logOutbound(conv.id, r.messages?.[0]?.id, "interactive", `${body}\n[زر: نموذج طلب التوريد]`);
  } catch {
    await say(customer, conv, `${body}\n\n${url}`, null);
  }
}

/** Buttons that start with "src:" (sourcing PDFs and report). Returns false if not ours. */
export async function handleSourcingButton(customer: Customer, conv: Conversation, id: string): Promise<boolean> {
  const m = /^src:(view|edit|ok|full|smp):([0-9a-f-]{36})$/i.exec(id);
  if (!m) return false;
  const ctx = { customerId: customer.id, name: customer.full_name, say: (t: string, b?: { id: string; title: string }[] | null) => say(customer, conv, t, b === undefined ? NAV_BUTTONS : b) };
  const [, action, sid] = m;
  if (action === "edit") await sendSourcingLink(customer, conv, sid);
  else if (action === "view") await viewSourcing(sid, ctx);
  else if (action === "ok") await approveReport(sid, ctx);
  else if (action === "full") await chooseIntegrated(sid, ctx);
  else await requestSamples(sid, ctx);
  return true;
}
