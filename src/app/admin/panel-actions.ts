"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/supabase";
import { wa, WaApiError } from "@/lib/whatsapp/send";
import { assertStaff, ALL_ROLES, type StaffRole } from "@/lib/auth/staff";
import { HUMAN_MODE_HOURS } from "@/lib/bot/handoff";
import { notifyStaff, pickAssignee, TASK_TYPE_AR } from "@/lib/bot/tasks";
import type { ActionResult } from "./actions";
import { cancelOrder, createOrderFromQuote, createServiceOrder, sendFclOffer, setStage } from "@/lib/orders/orders";
import { confirmPayment, recordManualPayment, rejectPayment } from "@/lib/orders/payments";

const now = () => new Date().toISOString();
const done = (msg: string, ...paths: string[]): ActionResult => {
  for (const p of paths.length ? paths : ["/admin"]) revalidatePath(p, "layout");
  return { ok: true, msg };
};
const fail = (msg: string): ActionResult => ({ ok: false, msg });

async function run(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try { return await fn(); }
  catch (e) { console.error("[panel]", e); return fail(e instanceof Error && e.message.startsWith("غير مصرح") ? e.message : "حدثت مشكلة، يرجى المحاولة مرة أخرى"); }
}
async function audit(actor: string, action: string, entity: string, entityId: string, data?: unknown) {
  await db().from("audit_log").insert({ actor, action, entity, entity_id: entityId, data });
}

async function loadConv(id: string) {
  const r = await db().from("conversations").select("id, mode, state, last_inbound_at, customer_id, customers(wa_id)").eq("id", id).single();
  if (r.error) throw r.error;
  return r.data as unknown as { id: string; mode: string; state: Record<string, unknown>; last_inbound_at: string | null; customer_id: string; customers: { wa_id: string } };
}

/** Staff takes the chat: the bot goes silent for HUMAN_MODE_HOURS (renewed with every staff reply). */
async function setHuman(conv: { id: string; state: Record<string, unknown> }, staffId: string) {
  const state = { ...conv.state, human_until: new Date(Date.now() + HUMAN_MODE_HOURS * 3600_000).toISOString() };
  await db().from("conversations").update({ mode: "human", state, assigned_staff: staffId }).eq("id", conv.id);
}

// ---------------------------------------------------------------- inbox
export async function sendReply(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const text = String(fd.get("text") ?? "").trim().slice(0, 4000);
    if (!text) return fail("اكتب الرسالة أولاً");
    const conv = await loadConv(String(fd.get("conversation_id") ?? ""));

    if (!conv.last_inbound_at || Date.now() - new Date(conv.last_inbound_at).getTime() > 24 * 3600_000) {
      return fail("مرّ أكثر من 24 ساعة على آخر رسالة من العميل، وواتساب لا يسمح بإرسال رسالة حرة. انتظر حتى يراسلكم العميل.");
    }
    let waId: string | undefined;
    try {
      const r = await wa.text(conv.customers.wa_id, text);
      waId = r.messages?.[0]?.id;
    } catch (e) {
      if (e instanceof WaApiError && e.code === 131047) return fail("انتهت نافذة الـ24 ساعة لهذا العميل، ولا يمكن إرسال رسالة حرة.");
      if (e instanceof WaApiError && e.code === 131030) return fail("رقم العميل غير مضاف إلى قائمة الأرقام المسموح بها في الرقم التجريبي.");
      throw e;
    }
    await db().from("messages").insert({ conversation_id: conv.id, wa_message_id: waId, direction: "out", type: "text", body: text, sent_by_staff: me.id });
    await setHuman(conv, me.id);
    await db().from("conversations").update({ staff_seen_at: now() }).eq("id", conv.id);
    return done("تم الإرسال ✓", `/admin/inbox/${conv.id}`);
  });
}

export async function takeOver(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const conv = await loadConv(String(fd.get("conversation_id") ?? ""));
    await setHuman(conv, me.id);
    await audit(me.id, "conversation.taken", "conversations", conv.id);
    return done("أوقفنا الرد الآلي، والمحادثة الآن معك ✓", `/admin/inbox/${conv.id}`);
  });
}

/** Hands the chat back to the bot and closes the open "talk to staff" tasks. */
export async function returnToBot(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const conv = await loadConv(String(fd.get("conversation_id") ?? ""));
    const { human_until: _h, ...state } = conv.state;
    await db().from("conversations").update({ mode: "bot", state, assigned_staff: null }).eq("id", conv.id);
    await db().from("tasks").update({ status: "done", done_at: now(), done_by: me.id })
      .eq("customer_id", conv.customer_id).eq("type", "handoff").in("status", ["open", "in_progress"]);
    await audit(me.id, "conversation.returned", "conversations", conv.id);
    return done("عادت المحادثة إلى الرد الآلي ✓", `/admin/inbox/${conv.id}`);
  });
}

// ---------------------------------------------------------------- tasks
export async function updateTask(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const op = String(fd.get("op") ?? "");
    const note = String(fd.get("note") ?? "").trim().slice(0, 500) || undefined;
    const patch: Record<string, unknown> =
      op === "take" ? { status: "in_progress", assigned_to: me.id }
      : op === "done" ? { status: "done", done_at: now(), done_by: me.id, ...(note ? { note } : {}) }
      : op === "reopen" ? { status: "open", done_at: null, done_by: null }
      : op === "note" ? { note: note ?? null }
      : {};
    if (!Object.keys(patch).length) return fail("عملية غير معروفة");
    const r = await db().from("tasks").update(patch).eq("id", id);
    if (r.error) throw r.error;
    await audit(me.id, `task.${op}`, "tasks", id, note ? { note } : undefined);
    return done(op === "done" ? "تم إغلاق المهمة ✓" : op === "take" ? "المهمة الآن باسمك ✓" : "تم الحفظ ✓");
  });
}

// ---------------------------------------------------------------- staff (admin only)
const StaffSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
  role: z.enum(["admin", "sales", "china_team", "finance", "legal", "support"]),
  wa_id: z.string().trim().transform((s) => s.replace(/\D/g, "").replace(/^0(5\d{8})$/, "966$1").replace(/^00/, "")).optional(),
});

export async function addStaff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const p = StaffSchema.safeParse(Object.fromEntries(fd));
    if (!p.success) return fail("يرجى مراجعة البيانات: الاسم، بريد صحيح، وكلمة مرور 8 أحرف على الأقل");
    const { full_name, email, password, role, wa_id } = p.data;

    const exists = await db().from("staff").select("id").eq("email", email).maybeSingle();
    if (exists.data) return fail("هذا البريد مسجّل لموظف آخر");
    const u = await db().auth.admin.createUser({ email, password, email_confirm: true });
    if (u.error || !u.data.user) return fail("تعذّر إنشاء الحساب، ربما البريد مستخدم مسبقاً");

    const r = await db().from("staff").insert({
      auth_user_id: u.data.user.id, email, full_name, role: role as StaffRole, active: true,
      wa_id: wa_id || null, notify: fd.get("notify") === "on" && !!wa_id,
    }).select("id").single();
    if (r.error) { await db().auth.admin.deleteUser(u.data.user.id); throw r.error; }
    await setStaffDepartments(r.data.id, fd);
    await audit(me.id, "staff.added", "staff", r.data.id, { email, role });
    return done(`تمت إضافة ${full_name} ✓`, "/admin/staff");
  });
}

export async function updateStaff(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const id = String(fd.get("id") ?? "");
    const op = String(fd.get("op") ?? "");
    if (id === me.id && op !== "save") return fail("لا يمكنك إيقاف حسابك أنت");
    const row = await db().from("staff").select("auth_user_id, active").eq("id", id).single();
    if (row.error) throw row.error;

    if (op === "toggle") {
      await db().from("staff").update({ active: !row.data.active }).eq("id", id);
      await audit(me.id, row.data.active ? "staff.disabled" : "staff.enabled", "staff", id);
      return done(row.data.active ? "تم إيقاف الحساب ✓" : "تم تفعيل الحساب ✓", "/admin/staff");
    }
    if (op === "password") {
      const pw = String(fd.get("password") ?? "");
      if (pw.length < 8) return fail("كلمة المرور 8 أحرف على الأقل");
      const r = await db().auth.admin.updateUserById(row.data.auth_user_id, { password: pw });
      if (r.error) throw r.error;
      await audit(me.id, "staff.password_reset", "staff", id);
      return done("تم تغيير كلمة المرور ✓", "/admin/staff");
    }
    if (op === "save") {
      const role = String(fd.get("role") ?? "");
      if (!(ALL_ROLES as string[]).includes(role)) return fail("الدور غير صحيح");
      if (id === me.id && role !== "admin") return fail("لا يمكنك إزالة صلاحية المدير عن نفسك");
      const wa_id = String(fd.get("wa_id") ?? "").replace(/\D/g, "").replace(/^0(5\d{8})$/, "966$1").replace(/^00/, "") || null;
      await db().from("staff").update({ role, wa_id, notify: fd.get("notify") === "on" && !!wa_id }).eq("id", id);
      await setStaffDepartments(id, fd);
      await audit(me.id, "staff.updated", "staff", id, { role, wa_id });
      return done("تم الحفظ ✓", "/admin/staff");
    }
    return fail("عملية غير معروفة");
  });
}

// ---------------------------------------------------------------- orders
const notifyMsg = (ok: string, notified: boolean | null | undefined, reason?: string) =>
  notified === false ? `${ok} — ⚠️ لم يصل إشعار للعميل: ${reason ?? "تعذّر الإرسال"}` : ok;
const amount = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[,٬\s]/g, ""));

export async function orderSetStage(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const r = await setStage(id, String(fd.get("stage") ?? ""), me.id, {
      note: String(fd.get("note") ?? "").trim().slice(0, 300) || undefined,
      notify: fd.get("notify") === "on",
    });
    if (!r.ok) return fail(r.error);
    return done(notifyMsg(`تم تحديث الحالة إلى «${r.stage.name_ar}» ✓`, r.notified, r.reason), `/admin/orders/${id}`);
  });
}

export async function orderCancel(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const r = await cancelOrder(id, me.id, String(fd.get("reason") ?? "").trim().slice(0, 300), fd.get("notify") === "on");
    if (!r.ok) return fail(r.error);
    return done(notifyMsg("تم إلغاء الطلب", r.notified, r.reason), `/admin/orders/${id}`);
  });
}

export async function orderFromQuote(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const quoteId = String(fd.get("quote_id") ?? "");
    const q = await db().from("shipping_quotes").select("status, total").eq("id", quoteId).single();
    if (q.data?.total === null || q.data?.total === undefined) return fail("لا يوجد سعر لهذه التسعيرة");
    if (q.data.status !== "accepted") await db().from("shipping_quotes").update({ status: "accepted", accepted_at: now() }).eq("id", quoteId);
    const r = await createOrderFromQuote(quoteId, me.id);
    return done(notifyMsg(r.created ? `تم إنشاء الطلب ${r.order.code} ✓` : `الطلب موجود: ${r.order.code}`, r.notified), `/admin/quotes/${quoteId}`);
  });
}

export async function fclOffer(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const quoteId = String(fd.get("quote_id") ?? "");
    const base = amount(fd.get("base"));
    if (!(base > 0) || base > 10_000_000) return fail("يرجى كتابة السعر قبل الضريبة");
    const r = await sendFclOffer(quoteId, base, String(fd.get("note") ?? "").trim().slice(0, 500), me.id);
    if (!r.ok) return fail(r.error);
    return done(notifyMsg(`تم إرسال العرض (${r.total.toLocaleString("en-US")} ريال شامل الضريبة) ✓`, r.notified, r.reason), `/admin/quotes/${quoteId}`);
  });
}

export async function newServiceOrder(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const customerId = String(fd.get("customer_id") ?? "");
    const serviceKey = String(fd.get("service_key") ?? "");
    const title = String(fd.get("title") ?? "").trim();
    const base = amount(fd.get("base"));
    const svc = await db().from("services").select("name_ar").eq("key", serviceKey).maybeSingle();
    if (!svc.data) return fail("يرجى اختيار الخدمة");
    if (!(base > 0)) return fail("يرجى كتابة المبلغ قبل الضريبة");
    const r = await createServiceOrder({ customerId, serviceKey, title: title || svc.data.name_ar, base, staffId: me.id });
    return done(notifyMsg(`تم إنشاء الطلب ${r.order.code} ✓`, r.notified, r.reason), "/admin");
  });
}

export async function saveStage(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const key = String(fd.get("key") ?? "");
    const name_ar = String(fd.get("name_ar") ?? "").trim().slice(0, 60);
    if (!name_ar) return fail("يرجى كتابة اسم المرحلة");
    const row = { name_ar, message_ar: String(fd.get("message_ar") ?? "").trim().slice(0, 500) || null, notify: fd.get("notify") === "on", active: fd.get("active") === "on" };
    const r = await db().from("order_stages").update(row).eq("key", key);
    if (r.error) throw r.error;
    await audit(me.id, "stage.updated", "order_stages", key, row);
    return done("تم الحفظ ✓", "/admin/orders/stages");
  });
}

// ---------------------------------------------------------------- payments
const FINANCE_OK = ALL_ROLES; // any staff can review; tighten to ["admin","finance"] if the client wants

export async function paymentConfirm(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(FINANCE_OK);
    const r = await confirmPayment(String(fd.get("id") ?? ""), me.id, String(fd.get("note") ?? "").trim().slice(0, 300) || undefined);
    if (!r.ok) return fail(r.error);
    const msg = r.moved ? `تم تأكيد الدفع ✓ وانتقل الطلب إلى «${r.stage}»` : "تم تأكيد الدفع ✓";
    return done(notifyMsg(msg, r.notified, "reason" in r ? r.reason : undefined));
  });
}

export async function paymentReject(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(FINANCE_OK);
    const r = await rejectPayment(String(fd.get("id") ?? ""), me.id, String(fd.get("reason") ?? "").trim().slice(0, 300));
    if (!r.ok) return fail(r.error);
    return done(notifyMsg("تم رفض الإيصال وإبلاغ العميل", r.notified, r.reason));
  });
}

export async function paymentManual(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(FINANCE_OK);
    const orderId = String(fd.get("order_id") ?? "");
    const value = amount(fd.get("amount"));
    if (!(value > 0)) return fail("يرجى كتابة المبلغ المستلم");
    const r = await recordManualPayment(orderId, me.id, value, String(fd.get("note") ?? "").trim().slice(0, 300) || undefined);
    const msg = r.moved ? `تم تسجيل الدفع ✓ وانتقل الطلب إلى «${r.stage}»` : "تم تسجيل الدفع ✓";
    return done(notifyMsg(msg, r.notified, "reason" in r ? r.reason : undefined));
  });
}

// ---------------------------------------------------------------- departments & routing
async function setStaffDepartments(staffId: string, fd: FormData) {
  const keys = [...fd.keys()].filter((k) => k.startsWith("dept_")).map((k) => k.slice(5));
  await db().from("staff_departments").delete().eq("staff_id", staffId);
  if (keys.length) await db().from("staff_departments").insert(keys.map((department_key) => ({ staff_id: staffId, department_key })));
}

export async function saveRouting(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const rows = [...fd.entries()].filter(([k]) => k.startsWith("route_")).map(([k, v]) => ({ task_type: k.slice(6), department_key: String(v) || null }));
    const r = await db().from("task_routing").upsert(rows, { onConflict: "task_type" });
    if (r.error) throw r.error;
    await audit(me.id, "routing.updated", "task_routing", "-", rows);
    return done("تم حفظ التوزيع ✓", "/admin/staff");
  });
}

export async function saveDepartment(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const key = String(fd.get("key") ?? "");
    const name_ar = String(fd.get("name_ar") ?? "").trim().slice(0, 40);
    if (name_ar.length < 2) return fail("يرجى كتابة اسم القسم");
    const description_ar = String(fd.get("description_ar") ?? "").trim().slice(0, 300) || null;
    const row = { name_ar, description_ar, active: fd.get("active") === "on", show_to_customer: fd.get("show_to_customer") === "on" };
    if (key) {
      await db().from("departments").update(row).eq("key", key);
    } else {
      const max = await db().from("departments").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
      await db().from("departments").insert({ key: `dep_${Date.now().toString(36)}`, ...row, active: true, show_to_customer: true, sort_order: (max.data?.sort_order ?? 0) + 1 });
    }
    await audit(me.id, key ? "department.updated" : "department.created", "departments", key || "-", row);
    return done("تم الحفظ ✓", "/admin/staff");
  });
}

/** Delete a department: its staff links go with it; its open tasks and routes fall back to "no department". */
export async function deleteDepartment(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(["admin"]);
    const key = String(fd.get("key") ?? "");
    const left = await db().from("departments").select("key", { count: "exact", head: true }).eq("active", true).neq("key", key);
    if (!left.count) return fail("لا يمكن حذف آخر قسم مفعّل");
    const r = await db().from("departments").delete().eq("key", key).select("name_ar").maybeSingle();
    if (r.error) throw r.error;
    await audit(me.id, "department.deleted", "departments", key, { name_ar: r.data?.name_ar });
    return done(`تم حذف «${r.data?.name_ar ?? ""}» ✓ — راجع توزيع الطلبات`, "/admin/staff");
  });
}

/** Move a task to another department and/or staff member (alerts the new owner). */
export async function reassignTask(_: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const me = await assertStaff(ALL_ROLES);
    const id = String(fd.get("id") ?? "");
    const target = String(fd.get("target") ?? ""); // "dep:<key>" or "staff:<id>"
    const t = await db().from("tasks").select("title, type").eq("id", id).single();
    if (t.error) throw t.error;
    let patch: Record<string, unknown>, dept: string | null = null, label = "", onlyId: string | undefined;
    if (target.startsWith("dep:")) {
      dept = target.slice(4);
      const who = await pickAssignee(dept);
      patch = { department_key: dept, assigned_to: who?.id ?? null, status: "open" };
      onlyId = who?.id;
      label = (await db().from("departments").select("name_ar").eq("key", dept).single()).data?.name_ar ?? "";
      if (who) label += ` (${who.full_name})`;
    } else if (target.startsWith("staff:")) {
      const sid = target.slice(6);
      const st = await db().from("staff").select("full_name").eq("id", sid).single();
      patch = { assigned_to: sid, status: "open" };
      onlyId = sid;
      label = st.data?.full_name ?? "";
    } else return fail("اختر القسم أو الموظف");
    await db().from("tasks").update(patch).eq("id", id);
    await audit(me.id, "task.reassigned", "tasks", id, { target });
    await notifyStaff(`🔁 حُوّلت إليك مهمة (${TASK_TYPE_AR[t.data.type] ?? t.data.type}) من ${me.full_name}\n${t.data.title}`, undefined, dept, onlyId);
    return done(`تم التحويل إلى ${label} ✓`);
  });
}
