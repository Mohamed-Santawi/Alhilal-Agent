import { db } from "../supabase";
import { env } from "../env";
import { wa } from "../whatsapp/send";
import { logOutbound, type Conversation, type Customer } from "../bot/repo";
import { NAV_BUTTONS, sendMainMenu } from "../bot/menu";
import { chat, type ChatMessage } from "./openrouter";
import { contextNote, SYSTEM_PROMPT } from "./prompt";
import { departmentsText } from "./classify";
import { listDepartments } from "../bot/tasks";
import { runTool, TOOL_DEFS, type ToolCtx } from "./tools";

const HISTORY = 20;       // messages of context
const MAX_ROUNDS = 5;     // tool-call rounds per reply
const TIMEOUT_MS = 45_000;

export const agentEnabled = () => Boolean(env().OPENROUTER_API_KEY);

/** Turns the stored WhatsApp history into chat turns (alternating user / assistant). */
export async function loadHistory(convId: string): Promise<ChatMessage[]> {
  const r = await db().from("messages").select("direction, type, body").eq("conversation_id", convId)
    .order("created_at", { ascending: false }).limit(HISTORY);
  const rows = [...(r.data ?? [])].reverse(); // oldest → newest
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of rows) {
    const role = m.direction === "in" ? "user" : "assistant";
    const text = (m.body ?? "").trim() || (m.type === "image" ? "[صورة]" : m.type === "document" ? "[ملف]" : m.type === "audio" ? "[رسالة صوتية]" : `[${m.type}]`);
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n${text.slice(0, 1500)}`;
    else turns.push({ role, content: text.slice(0, 1500) });
  }
  while (turns.length && turns[0].role === "assistant") turns.shift(); // must start with the customer
  // Must END with the customer too (e.g. a welcome menu was sent right before the agent runs):
  // fold trailing bot messages into the context instead of leaving the assistant "mid-sentence".
  const tail: string[] = [];
  while (turns.length && turns[turns.length - 1].role === "assistant") tail.unshift(turns.pop()!.content);
  if (tail.length && turns.length) turns[turns.length - 1].content += `\n\n(ملاحظة للنظام: تم إرسال هذا للعميل للتو: ${tail.join(" / ")})`;
  return turns;
}

/** Pulls a trailing [[a|b|c]] choice line out of the model's reply. */
export function splitOptions(text: string) {
  const m = text.match(/\[\[([^\]]+)\]\]\s*$/);
  if (!m) return { body: text.trim(), options: [] as string[] };
  const options = [...new Set(m[1].split("|").map((o) => o.trim()).filter(Boolean))].slice(0, 10);
  return { body: text.slice(0, m.index).trim(), options };
}

/**
 * Sends the agent's reply so the customer can tap instead of type:
 *   choices from the model → buttons (≤3) or a list (≤10); tapping sends the choice as their message
 *   no choices → "where next?" buttons (menu, my orders, staff)
 */
async function sendReply(customer: Customer, conv: Conversation, raw: string, plain = false) {
  const { body, options } = splitOptions(raw);
  const text = body || "اختر 👇";
  const log = (id: string | undefined, t: string) => logOutbound(conv.id, id, "interactive", t);
  try {
    if (text.length <= 1000) {
      if (options.length && options.length <= 3) {
        const r = await wa.buttons(customer.wa_id, text, options.map((o, i) => ({ id: `opt:${i}`, title: o.slice(0, 20) })));
        return void (await log(r.messages?.[0]?.id, `${text}\n[${options.join(" | ")}]`));
      }
      if (options.length > 3) {
        const r = await wa.list(customer.wa_id, text, "اختر", [{ title: "الخيارات", rows: options.map((o, i) => ({ id: `opt:${i}`, title: o.slice(0, 24) })) }]);
        return void (await log(r.messages?.[0]?.id, `${text}\n[${options.join(" | ")}]`));
      }
      if (!plain) {
        const r = await wa.buttons(customer.wa_id, text, NAV_BUTTONS);
        return void (await log(r.messages?.[0]?.id, text));
      }
    }
  } catch (err) {
    console.warn("[agent] interactive reply failed, sending text", err);
  }
  const full = options.length ? `${text}\n\n${options.map((o) => `• ${o}`).join("\n")}` : text;
  for (let i = 0; i < full.length; i += 3800) {
    const part = full.slice(i, i + 3800);
    const r = await wa.text(customer.wa_id, part);
    await logOutbound(conv.id, r.messages?.[0]?.id, "text", part);
  }
}

/** Answers a free-text message with the LLM + tools. Never throws: falls back to the menu. */
export async function runAgent(customer: Customer, conv: Conversation, waMessageId?: string): Promise<void> {
  if (waMessageId) wa.typing(waMessageId).catch(() => {});
  const ctx: ToolCtx = { customer, conv, sent: false, stop: false };
  const abort = AbortSignal.timeout(TIMEOUT_MS);

  try {
    const messages: ChatMessage[] = [
      { role: "system", content: [
        { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
        { type: "text", text: `${contextNote(customer)}\n\nالأقسام (للتحويل إلى موظف عبر handoff_to_human، اختر القسم حسب موضوع العميل):\n${departmentsText(await listDepartments())}` },
      ] },
      ...(await loadHistory(conv.id)),
    ];

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const { message, usage } = await chat(messages, TOOL_DEFS, { signal: abort });
      if (usage) console.log(`[agent] tokens in=${usage.prompt_tokens} out=${usage.completion_tokens}`);

      if (!message.tool_calls?.length) {
        const text = (message.content ?? "").trim();
        if (text) await sendReply(customer, conv, text, ctx.sent); // a tool already sent buttons this turn → no extra nav buttons
        else if (!ctx.sent) await sendMainMenu(customer.wa_id, "كيف يمكننا مساعدتك؟");
        return;
      }

      messages.push({ role: "assistant", content: message.content ?? null, tool_calls: message.tool_calls });
      for (const call of message.tool_calls) {
        let result: unknown;
        try { result = await runTool(call.function.name, call.function.arguments, ctx); }
        catch (err) { console.error("[agent] tool failed", call.function.name, err); result = { error: "tool failed" }; }
        console.log(`[agent] tool ${call.function.name}`);
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 8000) });
      }
      if (ctx.stop) return; // registration / handoff took over the conversation
    }
    if (!ctx.sent) await sendMainMenu(customer.wa_id, "كيف يمكننا مساعدتك؟");
  } catch (err) {
    console.error("[agent] failed", err);
    if (!ctx.sent) {
      await sendMainMenu(customer.wa_id, "أهلاً بك 👋 يمكنك الاختيار من القائمة، أو كتابة سؤالك مرة أخرى.").catch(() => {});
    }
  }
}
