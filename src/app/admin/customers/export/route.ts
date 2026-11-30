import { NextResponse, type NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth/staff";
import { db } from "@/lib/supabase";

export const runtime = "nodejs";

const csv = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" }) : "");

/** Customers as a CSV file that opens in Excel (Arabic-safe UTF-8 with BOM). */
export async function GET(req: NextRequest) {
  const me = await currentStaff();
  if (!me || !["admin", "sales", "finance"].includes(me.role)) return new NextResponse("unauthorized", { status: 401 });
  const r = req.nextUrl.searchParams.get("r") ?? "all";

  let q = db().from("customers")
    .select("code, full_name, wa_id, email, type, company_name, registration_complete, lead_at, marketing_consent_at, created_at, addresses(city)")
    .order("created_at", { ascending: false }).limit(10000);
  if (r === "registered") q = q.eq("registration_complete", true);
  if (r === "lead") q = q.eq("registration_complete", false).not("full_name", "is", null);
  if (r === "guest") q = q.eq("registration_complete", false).is("full_name", null);
  if (r === "consent") q = q.not("marketing_consent_at", "is", null);
  const { data, error } = await q;
  if (error) return new NextResponse("error", { status: 500 });

  const head = ["رقم العميل", "الاسم", "الجوال", "البريد", "النوع", "الشركة", "المدينة", "التسجيل", "موافق على العروض", "تاريخ الموافقة", "أول تواصل"];
  const rows = (data ?? []).map((c) => [
    c.code, c.full_name, `+${c.wa_id}`, c.email,
    c.type === "company" ? "شركة" : c.type === "individual" ? "فرد" : "",
    c.company_name, (c.addresses as { city: string }[] | null)?.[0]?.city ?? "",
    c.registration_complete ? "كامل" : c.full_name ? "سريع" : "زائر",
    c.marketing_consent_at ? "نعم" : "لا", day(c.marketing_consent_at), day(c.created_at),
  ]);
  const body = "﻿" + [head, ...rows].map((row) => row.map(csv).join(",")).join("\r\n");
  await db().from("audit_log").insert({ actor: me.id, action: "customers.exported", entity: "customers", entity_id: r, data: { count: rows.length } });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hilal-customers-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
