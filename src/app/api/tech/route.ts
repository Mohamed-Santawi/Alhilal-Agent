import { NextResponse, type NextRequest } from "next/server";
import { claimFormToken, releaseFormToken } from "@/lib/forms/tokens";
import { submitTechRequest } from "@/lib/bot/tech";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Web dev / automation request form submit (name + what they need). One-time link. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const tok = await claimFormToken(String(body.token ?? ""), "tech");
  if (!tok) return NextResponse.json({ error: "expired" }, { status: 410 });
  try {
    const r = await submitTechRequest(tok.customer_id, body);
    if (!r.ok) {
      await releaseFormToken(tok.id);
      return NextResponse.json({ error: r.error }, { status: 422 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[tech] submit failed", e);
    await releaseFormToken(tok.id);
    return NextResponse.json({ error: "حدث خطأ، حاول مرة أخرى" }, { status: 500 });
  }
}
