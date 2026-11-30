import { requireStaff, ROLE_AR, type StaffRole } from "@/lib/auth/staff";
import { db } from "@/lib/supabase";
import { addStaff, deleteDepartment, saveDepartment, saveRouting, updateStaff } from "../../panel-actions";
import { TASK_TYPE_AR } from "@/lib/bot/tasks";
import { ActionForm, SaveButton } from "../../ui";
import { Badge, Card, PageTitle } from "../bits";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30";
const ROLE_HINT: Record<StaffRole, string> = {
  admin: "كل شيء، ومنها الأسعار والموظفون", finance: "المحادثات والمهام + الأسعار", sales: "المحادثات والمهام والتسعيرات",
  china_team: "المحادثات والمهام والتسعيرات", legal: "المحادثات والمهام والتسعيرات", support: "المحادثات والمهام والتسعيرات",
};

export default async function StaffAdmin() {
  const me = await requireStaff(["admin"]);
  const [{ data }, depts, links, routing] = await Promise.all([
    db().from("staff").select("id, full_name, email, role, wa_id, notify, active, created_at").order("created_at"),
    db().from("departments").select("*").order("sort_order"),
    db().from("staff_departments").select("staff_id, department_key"),
    db().from("task_routing").select("task_type, department_key"),
  ]);
  const deps = depts.data ?? [];
  const inDept = (sid: string, key: string) => (links.data ?? []).some((l) => l.staff_id === sid && l.department_key === key);
  const routeOf = (t: string) => routing.data?.find((r) => r.task_type === t)?.department_key ?? "";
  const roles = Object.keys(ROLE_AR) as StaffRole[];

  return (
    <div className="space-y-4">
      <PageTitle title="الموظفون" hint="كل موظف يدخل اللوحة ببريده وكلمة مروره. التنبيه على واتساب يصل للموظف عند كل طلب جديد." />

      <div className="space-y-2">
        {data?.map((s) => (
          <div key={s.id} className={`rounded-2xl bg-white p-4 shadow-sm ${s.active ? "" : "opacity-60"}`}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-[#0B1B3A]">{s.full_name}</span>
              <span className="text-sm text-slate-500" dir="ltr">{s.email}</span>
              {s.id === me.id && <Badge tone="navy">أنت</Badge>}
              {!s.active && <Badge tone="red">موقوف</Badge>}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <ActionForm action={updateStaff} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={s.id} /><input type="hidden" name="op" value="save" />
                <label className="w-40"><span className="mb-1 block text-xs text-slate-500">الدور</span>
                  <select name="role" defaultValue={s.role} className={input}>{roles.map((r) => <option key={r} value={r}>{ROLE_AR[r]}</option>)}</select></label>
                <label className="w-40"><span className="mb-1 block text-xs text-slate-500">واتساب للتنبيهات</span>
                  <input name="wa_id" defaultValue={s.wa_id ?? ""} placeholder="05xxxxxxxx" dir="ltr" className={input} /></label>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="notify" defaultChecked={s.notify} className="h-4 w-4 accent-[#B8923B]" /> تنبيه بطلبات قسمه</label>
                <div className="basis-full">
                  <span className="mb-1 block text-xs text-slate-500">الأقسام</span>
                  <div className="flex flex-wrap gap-3">
                    {deps.filter((d) => d.active).map((d) => (
                      <label key={d.key} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm">
                        <input type="checkbox" name={`dept_${d.key}`} defaultChecked={inDept(s.id, d.key)} className="accent-[#B8923B]" /> {d.name_ar}
                      </label>
                    ))}
                  </div>
                </div>
                <SaveButton />
              </ActionForm>
              <ActionForm action={updateStaff} className="flex items-end gap-2">
                <input type="hidden" name="id" value={s.id} /><input type="hidden" name="op" value="password" />
                <label className="w-40"><span className="mb-1 block text-xs text-slate-500">كلمة مرور جديدة</span>
                  <input name="password" type="password" autoComplete="new-password" className={input} /></label>
                <SaveButton label="تغيير" variant="ghost" />
              </ActionForm>
              {s.id !== me.id && (
                <ActionForm action={updateStaff} confirm={s.active ? `إيقاف حساب ${s.full_name}؟` : undefined}>
                  <input type="hidden" name="id" value={s.id} /><input type="hidden" name="op" value="toggle" />
                  <SaveButton label={s.active ? "إيقاف" : "تفعيل"} variant={s.active ? "danger" : "ghost"} />
                </ActionForm>
              )}
            </div>
          </div>
        ))}
      </div>

      <Card title="توزيع الطلبات على الأقسام">
        <p className="mb-3 text-sm text-slate-500">كل طلب يذهب لقسمه، ويُسند للموظف المسؤول في القسم (إذا كان فيه أكثر من موظف: الأقل انشغالاً)، ويصل التنبيه لموظفي القسم فقط. «التحدث مع موظف»: الذكاء الاصطناعي يقرأ موضوع العميل ويختار القسم من وصف الأقسام.</p>
        <ActionForm action={saveRouting} className="space-y-2">
          <div className="grid gap-2 md:grid-cols-2">
            {Object.entries(TASK_TYPE_AR).map(([type, label]) => (
              <label key={type} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span>{label}{type === "handoff" ? " (إذا لم يختر العميل)" : ""}</span>
                <select name={`route_${type}`} defaultValue={routeOf(type)} className="w-52 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm">
                  <option value="">بدون قسم (الكل)</option>
                  {deps.filter((d) => d.active).map((d) => <option key={d.key} value={d.key}>{d.name_ar}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="flex justify-end"><SaveButton label="حفظ التوزيع" /></div>
        </ActionForm>
      </Card>

      <Card title="الأقسام">
        <p className="mb-3 text-sm text-slate-500">اكتب لكل قسم «يختص بـ» بوضوح: الذكاء الاصطناعي يعتمد عليه في اختيار القسم المناسب لطلب العميل.</p>
        <div className="space-y-2">
          {deps.map((d) => (
            <div key={d.key} className="flex items-center gap-2">
            <ActionForm action={saveDepartment} className={`flex flex-1 flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 ${d.active ? "" : "opacity-60"}`}>
              <input type="hidden" name="key" value={d.key} />
              <input name="name_ar" defaultValue={d.name_ar} className="w-56 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-bold" />
              <input name="description_ar" defaultValue={d.description_ar ?? ""} placeholder="يختص بـ: …" className="min-w-64 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" />
              <span className="text-xs text-slate-500">{(links.data ?? []).filter((l) => l.department_key === d.key).length} موظف</span>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="show_to_customer" defaultChecked={d.show_to_customer} className="accent-[#B8923B]" /> يظهر للعميل</label>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={d.active} className="accent-[#B8923B]" /> مفعّل</label>
              <SaveButton />
            </ActionForm>
            <ActionForm action={deleteDepartment} confirm={`حذف قسم «${d.name_ar}»؟ مهامه المفتوحة تبقى بدون قسم.`}>
              <input type="hidden" name="key" value={d.key} />
              <SaveButton label="حذف" variant="danger" />
            </ActionForm>
            </div>
          ))}
          <ActionForm action={saveDepartment} className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed border-[#D4AF5A] px-3 py-2">
            <input name="name_ar" placeholder="قسم جديد، مثال: المبيعات" className="w-56 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" />
            <input name="description_ar" placeholder="يختص بـ: عروض الأسعار للشركات، العملاء الجدد…" className="min-w-64 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" />
            <input type="hidden" name="active" value="on" /><input type="hidden" name="show_to_customer" value="on" />
            <SaveButton label="+ إضافة قسم" />
          </ActionForm>
        </div>
      </Card>

      <Card title="إضافة موظف">
        <ActionForm action={addStaff} className="flex flex-wrap items-end gap-3">
          <label className="w-48"><span className="mb-1 block text-xs text-slate-500">الاسم</span><input name="full_name" className={input} /></label>
          <label className="w-56"><span className="mb-1 block text-xs text-slate-500">البريد الإلكتروني</span><input name="email" type="email" dir="ltr" autoComplete="off" className={input} /></label>
          <label className="w-44"><span className="mb-1 block text-xs text-slate-500">كلمة المرور (8 أحرف أو أكثر)</span><input name="password" type="password" autoComplete="new-password" className={input} /></label>
          <label className="w-40"><span className="mb-1 block text-xs text-slate-500">الدور</span>
            <select name="role" defaultValue="support" className={input}>{roles.map((r) => <option key={r} value={r}>{ROLE_AR[r]}</option>)}</select></label>
          <label className="w-40"><span className="mb-1 block text-xs text-slate-500">واتساب (اختياري)</span><input name="wa_id" placeholder="05xxxxxxxx" dir="ltr" className={input} /></label>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="notify" className="h-4 w-4 accent-[#B8923B]" /> تنبيه بطلبات قسمه</label>
          <div className="basis-full">
            <span className="mb-1 block text-xs text-slate-500">الأقسام</span>
            <div className="flex flex-wrap gap-3">
              {deps.filter((d) => d.active).map((d) => (
                <label key={d.key} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm">
                  <input type="checkbox" name={`dept_${d.key}`} className="accent-[#B8923B]" /> {d.name_ar}
                </label>
              ))}
            </div>
          </div>
          <SaveButton label="+ إضافة" />
        </ActionForm>
        <ul className="mt-4 space-y-1 text-xs text-slate-500">
          {roles.map((r) => <li key={r}><b>{ROLE_AR[r]}:</b> {ROLE_HINT[r]}</li>)}
          <li className="pt-2">⚠️ تنبيه واتساب يصل فقط إذا راسل الموظف رقم الشركة خلال آخر 24 ساعة (قاعدة واتساب). في الرقم التجريبي يجب أيضاً إضافة رقمه لقائمة الأرقام المسموح بها.</li>
        </ul>
      </Card>
    </div>
  );
}
