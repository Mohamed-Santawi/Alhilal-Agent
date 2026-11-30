import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/supabase";
import { peekFormToken } from "@/lib/forms/tokens";
import { saveLead } from "@/lib/bot/lead";

export const runtime = "nodejs";

/** Quick registration from the calculator: name (+ marketing consent). The mobile is the WhatsApp number. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const tok = await peekFormToken(String(body?.token ?? ""), "quote");
  if (!tok) return NextResponse.json({ error: "expired" }, { status: 410 });
  const r = await saveLead(tok.customer_id, String(body?.name ?? ""), body?.consent === true);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  const c = await db().from("customers").select("code").eq("id", tok.customer_id).single();
  return NextResponse.json({ ok: true, code: c.data?.code });
}
