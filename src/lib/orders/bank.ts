import { db } from "../supabase";

const sar = (n: unknown) => Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type Bank = { bank_name: string | null; bank_account_name: string | null; bank_iban: string | null; bank_note: string | null };

export async function getBank(): Promise<Bank> {
  const r = await db().from("shipping_settings").select("bank_name, bank_account_name, bank_iban, bank_note").eq("id", 1).single();
  return (r.data ?? { bank_name: null, bank_account_name: null, bank_iban: null, bank_note: null }) as Bank;
}

/** Bank transfer details for one order (or a fallback line if the admin hasn't filled them yet). */
export function paymentInstructions(o: { code: string; total_amount: number | null }, bank: Bank) {
  if (!bank.bank_iban) return "سيتواصل معك فريقنا بتفاصيل الدفع.";
  return [
    `💳 *الدفع بالتحويل البنكي*`,
    bank.bank_name ? `البنك: ${bank.bank_name}` : null,
    bank.bank_account_name ? `اسم الحساب: ${bank.bank_account_name}` : null,
    `الآيبان: ${bank.bank_iban}`,
    o.total_amount !== null ? `المبلغ: *${sar(o.total_amount)} ريال*` : null,
    `يرجى كتابة رقم الطلب *${o.code}* في وصف التحويل.`,
    bank.bank_note || null,
    ``,
    `بعد التحويل اضغط «رفع إيصال التحويل» وأرسل صورة الإيصال 👇`,
  ].filter((x) => x !== null).join("\n");
}

export const payButtons = (orderId: string) => [
  { id: `pay:${orderId}`, title: "رفع إيصال التحويل" },
  { id: `order:${orderId}`, title: "تفاصيل الطلب" },
  { id: "act:human", title: "التحدث مع موظف" },
];

