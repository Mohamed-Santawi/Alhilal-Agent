"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { assertStaff, ALL_ROLES } from "@/lib/auth/staff";
import type { ActionResult } from "./actions";
import { saveReport, sendReport } from "@/lib/sourcing/service";
import { SUPPLIER_FIELDS, type Supplier } from "@/lib/sourcing/types";

const ok = (msg: string, id: string): ActionResult => {
  revalidatePath(`/admin/sourcing/${id}`); revalidatePath("/admin/sourcing");
  return { ok: true, msg };
};
const fail = (msg: string): ActionResult => ({ ok: false, msg });

/** Sections 4 (suppliers) + 5 (recommendation) of the sourcing report. intent=save → draft; intent=send → save and send the PDF on WhatsApp. */
export async function sourcingReport(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const suppliers: Supplier[] = [0, 1, 2].map((i) => Object.fromEntries(SUPPLIER_FIELDS.map((f) => [f.key, String(fd.get(`s${i}_${f.key}`) ?? "")])));
    await saveReport(id, {
      suppliers,
      recommended: Number(fd.get("recommended")) || null,
      recommendation_reason: String(fd.get("recommendation_reason") ?? ""),
      total_estimated: String(fd.get("total_estimated") ?? ""),
      recommendation_notes: String(fd.get("recommendation_notes") ?? ""),
    }, me.id);
    if (fd.get("intent") !== "send") return ok("تم حفظ المسودة ✓ يمكنك معاينة PDF قبل الإرسال", id);
    const r = await sendReport(id, me.id);
    if (!r.ok) return fail(r.error ?? "تعذّر الإرسال");
    return ok(r.viaTemplate
      ? "تم الحفظ ✓ العميل خارج نافذة 24 ساعة: أُرسل له إشعار، وسيصله التقرير PDF فور ضغطه «تفاصيل الطلب»"
      : "تم إرسال التقرير PDF للعميل على الواتساب ✓", id);
  } catch (e) {
    console.error("[sourcing]", e);
    return fail(e instanceof Error && e.message.startsWith("غير مصرح") ? e.message : "حدثت مشكلة، يرجى المحاولة مرة أخرى");
  }
}

export async function sourcingStatus(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const status = String(fd.get("status") ?? "");
    if (!["closed", "cancelled", "in_progress"].includes(status)) return fail("حالة غير صحيحة");
    await db().from("sourcing_requests").update({ status }).eq("id", id);
    await db().from("audit_log").insert({ actor: me.id, action: `sourcing.${status}`, entity: "sourcing_requests", entity_id: id });
    return ok("تم تحديث الحالة ✓", id);
  } catch (e) {
    console.error("[sourcing]", e);
    return fail("حدثت مشكلة، يرجى المحاولة مرة أخرى");
  }
}
