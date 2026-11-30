import { chat } from "./openrouter";
import { env } from "../env";
import { listDepartments, type Department } from "../bot/tasks";

/** "- key: name — what it handles" lines, for prompts. */
export function departmentsText(depts: Department[]) {
  return depts.map((d) => `- ${d.key}: ${d.name_ar}${d.description_ar ? ` — يختص بـ: ${d.description_ar}` : ""}`).join("\n");
}

/**
 * Reads what the customer wrote and returns the department that should handle it,
 * or null if the topic isn't clear (or the AI is off).
 */
export async function classifyDepartment(text: string): Promise<string | null> {
  const clean = text.trim();
  if (!env().OPENROUTER_API_KEY || clean.length < 3) return null;
  const depts = await listDepartments();
  if (!depts.length) return null;
  if (depts.length === 1) return depts[0].key;
  try {
    const r = await chat([
      {
        role: "system",
        content: [
          "مهمتك فهم ما يحتاجه عميل شركة شحن واستيراد من سياق كلامه (وليس من كلمات بعينها)، وتحديد القسم المختص بخدمته. الأقسام ووصف ما يختص به كل قسم:",
          departmentsText(depts),
          "",
          "قد تصلك محادثة كاملة (العميل والبوت)؛ ركّز على حاجة العميل الأخيرة.",
          "أجب بمفتاح القسم فقط (مثل shipping) بدون أي كلام آخر.",
          "إذا لم يتضح ما يحتاجه العميل (مثل: «أريد موظف» فقط) أجب: none",
        ].join("\n"),
      },
      { role: "user", content: clean.slice(-3000) },
    ], [], { maxTokens: 10, signal: AbortSignal.timeout(15_000) });
    const answer = String(r.message.content ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    return depts.find((d) => d.key.toLowerCase() === answer)?.key ?? null;
  } catch (err) {
    console.warn("[classify] failed", err);
    return null;
  }
}
