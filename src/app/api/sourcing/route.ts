import { after, NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/supabase";
import { peekFormToken } from "@/lib/forms/tokens";
import { saveLead } from "@/lib/bot/lead";
import { sendRequestPdf, submitSourcing, type SourcingInput } from "@/lib/sourcing/service";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Sourcing form submit (customer sections 1, 2, 3). The request PDF goes to WhatsApp after the response. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const tok = await peekFormToken(String(body.token ?? ""), "sourcing");
  if (!tok) return NextResponse.json({ error: "expired" }, { status: 410 });

  const cust = (await db().from("customers").select("wa_id, full_name, email").eq("id", tok.customer_id).single()).data;
  if (!cust) return NextResponse.json({ error: "expired" }, { status: 410 });

  const editId = typeof body.edit_id === "string" && /^[0-9a-f-]{36}$/i.test(body.edit_id) ? body.edit_id : undefined;
  const r = await submitSourcing(tok.customer_id, `+${cust.wa_id}`, body as SourcingInput, editId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });

  // Quick registration: keep the name / email on the customer when we don't have them yet
  if (!cust.full_name) await saveLead(tok.customer_id, String(body.client_name ?? "")).catch(() => {});
  const email = String(body.client_email ?? "").trim();
  if (!cust.email && email) await db().from("customers").update({ email: email.slice(0, 120) }).eq("id", tok.customer_id);

  after(() => sendRequestPdf(r.id).catch((e) => console.error("[sourcing] request PDF failed", e)));
  return NextResponse.json({ ok: true, code: r.code });
}
