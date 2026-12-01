import { db } from "../supabase";
import { wa } from "../whatsapp/send";
import { audit, logOutbound, type Conversation, type Customer } from "./repo";
import { createTask, listDepartments, notifyStaff, pickAssignee, TASK_TYPE_AR } from "./tasks";
import { classifyDepartment } from "../ai/classify";
import { env } from "../env";

export const HUMAN_MODE_HOURS = 24;

/**
 * Hands the chat to a human: the bot stops replying for HUMAN_MODE_HOURS (or until staff hands it back),
 * and a task is created for the team.
 */
export async function handoffToHuman(customer: Customer, conv: Conversation, reason: string, department?: string | null) {
  const until = new Date(Date.now() + HUMAN_MODE_HOURS * 3600_000).toISOString();
  conv.state = { ...conv.state, human_until: until };
  await db().from("conversations").update({ mode: "human", state: conv.state }).eq("id", conv.id);

  // One open handoff task per customer: a new request refreshes it (new reason, department, deadline, assignee)
  const title = `تواصل مع ${customer.full_name ?? customer.code} (${customer.wa_id}) — ${reason}`;
  const dept = department ?? (await db().from("task_routing").select("department_key").eq("task_type", "handoff").maybeSingle()).data?.department_key ?? null;
  const open = await db().from("tasks").select("id").eq("customer_id", customer.id).eq("type", "handoff").in("status", ["open", "in_progress"]).limit(1);
  let assigneeId: string | null = null;
  if (open.data?.length) {
    const who = await pickAssignee(dept);
    assigneeId = who?.id ?? null;
    await db().from("tasks").update({
      title: title.slice(0, 300), status: "open", assigned_to: assigneeId, department_key: dept,
      created_at: new Date().toISOString(), due_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
    }).eq("id", open.data[0].id);
    await notifyStaff(`🔔 ${TASK_TYPE_AR.handoff} (تذكير)\n${title}${who ? `\nالمسؤول: ${who.full_name}` : ""}`, undefined, dept);
  } else {
    const t = await createTask({ customer_id: customer.id, type: "handoff", due_hours: 2, title, department: dept });
    assigneeId = t.assignee?.id ?? null;
  }
  if (assigneeId) await db().from("conversations").update({ assigned_staff: assigneeId }).eq("id", conv.id);
  await audit("bot", "conversation.handoff", "conversations", conv.id, { reason });

  const deptName = dept ? (await db().from("departments").select("name_ar").eq("key", dept).maybeSingle()).data?.name_ar : null;
  const text = `تم تحويل محادثتك إلى ${deptName ? `*${deptName}*` : "أحد موظفي خدمة العملاء"} 👤\nسيتواصل معك أحد الموظفين في أقرب وقت خلال أوقات العمل.\n\nيمكنك العودة إلى المساعد الآلي في أي وقت من الزر أدناه.`;
  const r = await wa.buttons(customer.wa_id, text, [{ id: "act:bot", title: "العودة للمساعد الآلي" }]);
  await logOutbound(conv.id, r.messages?.[0]?.id, "text", text);
}

/** True if the conversation is with a human right now. Expired human mode switches back to the bot. */
export async function isHumanMode(conv: Conversation): Promise<boolean> {
  if (conv.mode !== "human") return false;
  const until = typeof conv.state.human_until === "string" ? new Date(conv.state.human_until) : null;
  if (until && until < new Date()) {
    const { human_until: _h, ...rest } = conv.state;
    conv.state = rest;
    conv.mode = "bot";
    await db().from("conversations").update({ mode: "bot", state: rest }).eq("id", conv.id);
    return false;
  }
  return true;
}

/** Ends human mode and gives the chat back to the bot (customer pressed «العودة للمساعد الآلي»). */
export async function backToBot(conv: Conversation) {
  const { human_until: _h, ...rest } = conv.state;
  conv.state = rest;
  conv.mode = "bot";
  await db().from("conversations").update({ mode: "bot", state: rest, assigned_staff: null }).eq("id", conv.id);
  await db().from("tasks").update({ status: "done", done_at: new Date().toISOString(), note: "عاد العميل إلى المساعد الآلي" })
    .eq("customer_id", conv.customer_id).eq("type", "handoff").eq("status", "open");
}

/** Fallback when the AI is off: the customer picks the department from a list. */
export async function askDepartment(customer: Customer, conv: Conversation, reason: string) {
  const depts = await listDepartments(true);
  if (depts.length <= 1) return handoffToHuman(customer, conv, reason, depts[0]?.key);
  const text = "مع أي قسم تودّ التواصل؟ 👇";
  const r = depts.length <= 3
    ? await wa.buttons(customer.wa_id, text, depts.map((d) => ({ id: `dept:${d.key}`, title: d.name_ar.slice(0, 20) })))
    : await wa.list(customer.wa_id, text, "اختر القسم", [{ title: "الأقسام", rows: depts.slice(0, 10).map((d) => ({ id: `dept:${d.key}`, title: d.name_ar.slice(0, 24) })) }]);
  await logOutbound(conv.id, r.messages?.[0]?.id, "interactive", `${text}\n[${depts.map((d) => d.name_ar).join(" | ")}]`);
}

const NOISE = /^(التحدث مع موظف|القائمة الرئيسية|طلباتي|تفاصيل الطلب|هلا|مرحبا|السلام عليكم|اهلا|أهلا|نعم|لا)$/;

/**
 * "Talk to staff" button: the AI reads what the customer wrote recently and picks the department.
 * If the topic isn't clear yet, we ask the customer to describe it in one line, then route.
 */
export async function requestHuman(customer: Customer, conv: Conversation) {
  if (!env().OPENROUTER_API_KEY) return askDepartment(customer, conv, "طلب التحدث مع موظف");
  // The AI reads the recent conversation (customer + bot) to understand what the customer needs
  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  const recent = await db().from("messages").select("direction, type, body").eq("conversation_id", conv.id)
    .gte("created_at", since).order("created_at", { ascending: false }).limit(12);
  const lines = (recent.data ?? []).reverse().filter((m) => m.body && (m.type === "text" || m.type === "interactive" || m.direction === "out"));
  const customerSaid = lines.filter((m) => m.direction === "in" && !NOISE.test(String(m.body).trim()));
  const transcript = lines.map((m) => `${m.direction === "in" ? "العميل" : "البوت"}: ${String(m.body).slice(0, 300)}`).join("\n");
  const topic = customerSaid.map((m) => String(m.body).trim()).join("\n");
  const dept = customerSaid.length ? await classifyDepartment(transcript) : null;
  if (dept) return handoffToHuman(customer, conv, `طلب التحدث مع موظف — ${topic.split("\n").at(-1)!.slice(0, 150)}`, dept);

  conv.state = { ...conv.state, handoff_pending: new Date(Date.now() + 3600_000).toISOString() };
  await db().from("conversations").update({ state: conv.state }).eq("id", conv.id);
  const text = "يسعدنا تحويلك إلى القسم المختص 👤\nاكتب باختصار موضوع استفسارك، وسنحوّلك مباشرة إلى الموظف المسؤول.";
  const r = await wa.buttons(customer.wa_id, text, [{ id: "act:menu", title: "إلغاء" }]);
  await logOutbound(conv.id, r.messages?.[0]?.id, "interactive", text);
}

/** The customer described the topic after pressing "talk to staff" → route it. Returns false if no handoff was pending. */
export async function routePendingHandoff(customer: Customer, conv: Conversation, text: string): Promise<boolean> {
  const until = typeof conv.state.handoff_pending === "string" ? new Date(conv.state.handoff_pending) : null;
  if (!until) return false;
  const { handoff_pending: _p, ...rest } = conv.state;
  conv.state = rest;
  await db().from("conversations").update({ state: rest }).eq("id", conv.id);
  if (until < new Date()) return false;
  const dept = await classifyDepartment(text);
  await handoffToHuman(customer, conv, `طلب التحدث مع موظف — ${text.slice(0, 150)}`, dept);
  return true;
}
