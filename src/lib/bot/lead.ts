import { db } from "../supabase";
import { audit } from "./repo";

/** Arabic or Latin letters, 2–3+ words not required but at least 3 letters. */
export function cleanName(raw: string) {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 3 || !/[\p{L}]{2,}/u.test(name) || /\d{3,}/.test(name)) return null;
  return name;
}

/**
 * Stage 1 registration: saves the customer's name (and marketing consent) as a lead.
 * The mobile number is already known (their WhatsApp number). A fully registered customer's name is not overwritten.
 */
export async function saveLead(customerId: string, rawName: string, consent?: boolean) {
  const name = cleanName(rawName);
  if (!name) return { ok: false as const, error: "يرجى كتابة اسمك بشكل صحيح" };
  const c = await db().from("customers").select("registration_complete, full_name, lead_at, marketing_consent_at").eq("id", customerId).single();
  if (c.error) throw c.error;
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { lead_at: c.data.lead_at ?? now };
  if (!c.data.registration_complete || !c.data.full_name) patch.full_name = name;
  if (consent !== undefined) patch.marketing_consent_at = consent ? (c.data.marketing_consent_at ?? now) : null;
  const r = await db().from("customers").update(patch).eq("id", customerId);
  if (r.error) throw r.error;
  await audit(customerId, "customer.lead", "customers", customerId, { name, consent });
  return { ok: true as const, name };
}

export async function hasLead(customerId: string) {
  const c = await db().from("customers").select("full_name").eq("id", customerId).single();
  return !!c.data?.full_name;
}
