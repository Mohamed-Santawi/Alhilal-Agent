import { db } from "../supabase";
import { wa } from "../whatsapp/send";
import { publicBaseUrl } from "../env";

export type TaskType = "handoff" | "shipping_quote" | "fcl_request" | "special_request" | "service_request" | "payment_review" | "sourcing_request" | "sourcing_followup";

export const TASK_TYPE_AR: Record<string, string> = {
  handoff: "طلب التحدث مع موظف",
  shipping_quote: "طلب شحن",
  fcl_request: "طلب حاوية كاملة",
  special_request: "تسعير منتجات خاصة",
  payment_review: "مراجعة تحويل بنكي",
  service_request: "طلب خدمة",
  sourcing_request: "دراسة توريد (البحث عن مصنع)",
  sourcing_followup: "متابعة طلب توريد",
};

export type Department = { key: string; name_ar: string; description_ar: string | null; show_to_customer: boolean; sort_order: number; active: boolean };

export async function listDepartments(onlyCustomerVisible = false): Promise<Department[]> {
  let q = db().from("departments").select("*").eq("active", true).order("sort_order");
  if (onlyCustomerVisible) q = q.eq("show_to_customer", true);
  const r = await q;
  return (r.data ?? []) as Department[];
}

/** Department for a task type (admin-editable routing table). */
async function routeOf(type: TaskType): Promise<string | null> {
  const r = await db().from("task_routing").select("department_key").eq("task_type", type).maybeSingle();
  return r.data?.department_key ?? null;
}

/** Active member of the department with the fewest open tasks (simple fair rotation). */
export async function pickAssignee(department: string | null): Promise<{ id: string; full_name: string } | null> {
  if (!department) return null;
  const members = await db().from("staff_departments").select("staff(id, full_name, active)").eq("department_key", department);
  const people = ((members.data ?? []) as unknown as { staff: { id: string; full_name: string; active: boolean } | null }[])
    .map((m) => m.staff).filter((x): x is { id: string; full_name: string; active: boolean } => !!x?.active);
  if (!people.length) return null;
  const open = await db().from("tasks").select("assigned_to").in("assigned_to", people.map((x) => x.id)).in("status", ["open", "in_progress"]);
  const load = new Map(people.map((x) => [x.id, 0]));
  for (const t of open.data ?? []) load.set(t.assigned_to, (load.get(t.assigned_to) ?? 0) + 1);
  return people.sort((a, b) => (load.get(a.id)! - load.get(b.id)!))[0];
}

/**
 * Opens a task for the team: routed to a department (by type, or the one the customer picked),
 * auto-assigned to its least-busy member, and only that department is alerted on WhatsApp.
 */
export async function createTask(t: {
  customer_id: string; type: TaskType; title: string; due_hours?: number; quote_id?: string; order_id?: string; sourcing_id?: string;
  department?: string | null;
  /** Free text shown to staff on the task (customer's own description of the request). */
  details?: string;
  /** Extra lines / image for the staff WhatsApp alert (the title is always included). */
  alert?: { text?: string; imageUrl?: string };
}) {
  const department = t.department ?? (await routeOf(t.type));
  const assignee = await pickAssignee(department);
  const r = await db().from("tasks").insert({
    customer_id: t.customer_id,
    type: t.type,
    title: t.title.slice(0, 300),
    quote_id: t.quote_id ?? null,
    order_id: t.order_id ?? null,
    ...(t.sourcing_id ? { sourcing_id: t.sourcing_id } : {}),
    ...(t.details ? { details: t.details.slice(0, 4000) } : {}),
    department_key: department,
    assigned_to: assignee?.id ?? null,
    due_at: new Date(Date.now() + (t.due_hours ?? 24) * 3600_000).toISOString(),
  }).select("id").single();
  if (r.error) throw r.error;
  const base = publicBaseUrl();
  const dept = department ? (await db().from("departments").select("name_ar").eq("key", department).maybeSingle()).data?.name_ar : null;
  await notifyStaff(
    [
      `🔔 ${TASK_TYPE_AR[t.type] ?? "مهمة جديدة"}${dept ? ` — ${dept}` : ""}`,
      t.alert?.text ?? t.title,
      assignee ? `المسؤول: ${assignee.full_name}` : null,
      base ? `\n${base}/admin/tasks` : null,
    ].filter(Boolean).join("\n"),
    t.alert?.imageUrl,
    department,
  );
  return { id: r.data.id as string, assignee, department };
}

/**
 * WhatsApp alert to staff with notifications on.
 * Free text works only inside the 24h window (staff messaged the business number recently).
 * Outside it, if STAFF_ALERT_TEMPLATE is set (an approved Utility template with one body variable {{1}}),
 * the alert is sent as that template instead.
 */
export async function notifyStaff(text: string, imageUrl?: string, department?: string | null, onlyStaffId?: string) {
  try {
    // Department members with alerts on; if the department has none, everyone with alerts on
    const all = await db().from("staff").select("id, wa_id").eq("active", true).eq("notify", true).not("wa_id", "is", null);
    let people = (all.data ?? []) as { id: string; wa_id: string }[];
    if (department && people.length) {
      const m = await db().from("staff_departments").select("staff_id").eq("department_key", department);
      const ids = new Set((m.data ?? []).map((x) => x.staff_id));
      const inDept = people.filter((x) => ids.has(x.id));
      if (inDept.length) people = inDept;
    }
    if (onlyStaffId) people = people.filter((x) => x.id === onlyStaffId);
    const s = { data: people };
    const template = process.env.STAFF_ALERT_TEMPLATE;
    await Promise.all((s.data ?? []).map(async (x) => {
      const to = String(x.wa_id);
      try {
        if (imageUrl) await wa.image(to, imageUrl, text.slice(0, 1000));
        else await wa.text(to, text);
      } catch (err) {
        const code = (err as { code?: number })?.code;
        if (template && (code === 131047 || code === 131026)) {
          // Template variables can't hold new lines or long spaces
          const flat = text.replace(/\s*\n+\s*/g, " — ").replace(/\s{2,}/g, " ").slice(0, 900);
          await wa.template(to, template, "ar", [flat]).catch((e) => console.warn("[notify] template failed", to, e?.code ?? e));
        } else {
          console.warn("[notify] staff alert failed", to, code ?? err);
        }
      }
    }));
  } catch (err) {
    console.warn("[notify] failed", err);
  }
}
