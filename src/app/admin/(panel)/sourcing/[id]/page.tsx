import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/staff";
import { db } from "@/lib/supabase";
import { getSourcing } from "@/lib/sourcing/service";
import { SOURCING_STATUS_AR, SOURCING_TONE, SUPPLIER_FIELDS } from "@/lib/sourcing/types";
import { sourcingReport, sourcingStatus } from "../../../sourcing-actions";
import { ActionForm, SaveButton } from "../../../ui";
import { Badge, Card, PageTitle, sar, stamp } from "../../bits";

export const maxDuration = 60; // sending the report renders a PDF

const QUALITY: Record<string, string> = { low: "منخفضة", medium: "متوسطة", high: "مرتفعة" };
const inp = "w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-[#D4AF5A]";

export default async function SourcingDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await getSourcing(id);
  if (!r) notFound();

  const paths = r.products.flatMap((p) => p.photos);
  const [signed, order, svc, prep] = await Promise.all([
    paths.length ? db().storage.from("quote-photos").createSignedUrls(paths, 3600) : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    r.order_id ? db().from("orders").select("id, code, status, total_amount, paid_at").eq("id", r.order_id).single() : Promise.resolve({ data: null }),
    db().from("services").select("name_ar").eq("key", r.service_key).single(),
    r.prepared_by ? db().from("staff").select("full_name").eq("id", r.prepared_by).single() : Promise.resolve({ data: null }),
  ]);
  const url = Object.fromEntries((signed.data ?? []).map((s) => [s.path, s.signedUrl]));
  const o = order.data as { id: string; code: string; status: string; total_amount: number; paid_at: string | null } | null;
  const locked = ["approved", "closed", "cancelled"].includes(r.status);
  const sups = [0, 1, 2].map((i) => r.suppliers[i] ?? {});

  return (
    <>
      <PageTitle title={`طلب توريد ${r.code}`} hint={`${svc.data?.name_ar ?? r.service_key} · ${stamp(r.created_at)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={SOURCING_TONE[r.status]}>{SOURCING_STATUS_AR[r.status]}</Badge>
          {r.next_step === "integrated" && <Badge tone="green">يريد الخدمة المتكاملة</Badge>}
          {r.next_step === "samples" && <Badge tone="blue">طلب عينات</Badge>}
          <a href={`/admin/sourcing-pdf/${r.id}?mode=request`} target="_blank" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm">📄 PDF طلب العميل</a>
          <a href={`/admin/sourcing-pdf/${r.id}`} target="_blank" className="rounded-lg bg-[#0B1B3A] px-3 py-1.5 text-sm font-bold text-[#E9C77B]">📄 معاينة التقرير الكامل</a>
        </div>
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="1. بيانات العميل" className="lg:col-span-1">
          <dl className="space-y-1 text-sm">
            <Row k="الاسم" v={r.client_name} />
            <Row k="الجوال" v={r.client_phone} ltr />
            <Row k="البريد" v={r.client_email} ltr />
            <Row k="الدولة / المدينة" v={r.client_location} />
          </dl>
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
            <b className="text-[#0B1B3A]">رسوم البحث</b>
            {o ? (
              <p className="mt-1">
                <Link href={`/admin/orders/${o.id}`} className="font-bold underline" dir="ltr">{o.code}</Link> · {sar(o.total_amount)} ريال ·{" "}
                {o.paid_at ? <Badge tone="green">مدفوعة {stamp(o.paid_at)}</Badge> : <Badge tone="amber">بانتظار الدفع</Badge>}
              </p>
            ) : <p className="mt-1 text-slate-500">—</p>}
          </div>
          {r.approved_at && (
            <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              ✅ <b>6. اعتمد العميل التقرير</b><br />{r.approved_name} · {stamp(r.approved_at)}
            </div>
          )}
        </Card>

        <Card title="2. تفاصيل المنتج + 3. معلومات إضافية" className="lg:col-span-2">
          <div className="space-y-3">
            {r.products.map((p, i) => (
              <div key={i} className="flex gap-3 rounded-xl border border-slate-100 p-3">
                <div className="flex shrink-0 gap-1">
                  {p.photos.map((ph) => url[ph] && (
                    <a key={ph} href={url[ph]} target="_blank">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url[ph]} alt="" className="h-20 w-20 rounded-lg object-cover" />
                    </a>
                  ))}
                </div>
                <div className="text-sm">
                  <b className="text-[#0B1B3A]">{i + 1}. {p.name}</b>
                  <p className="whitespace-pre-line text-slate-600">{p.description}</p>
                  <p className="mt-1">الكمية: <b>{p.quantity}</b>{p.budget && <> · الميزانية: <b>{p.budget}</b></>}</p>
                </div>
              </div>
            ))}
          </div>
          <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
            <Row k="شعار أو تخصيص" v={r.customization === "yes" ? "نعم" : r.customization === "no" ? "لا" : null} />
            <Row k="مستوى الجودة" v={r.quality ? QUALITY[r.quality] : null} />
            <Row k="موعد الاستلام" v={r.delivery_time} />
            <Row k="يحتاج عينات" v={r.samples === null ? null : r.samples ? `نعم (${r.samples_count ?? 1})` : "لا"} />
            <Row k="ملاحظات" v={r.notes} />
            <Row k="ملاحظات أخرى" v={r.other_notes} />
          </dl>
        </Card>
      </div>

      <Card title="4 و5. الموردون المرشحون والتوصية النهائية (يعبّئها الفريق)" className="mt-4">
        {r.status === "submitted" && (
          <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ العميل لم يدفع رسوم البحث بعد. يمكنك الحفظ كمسودة، ويُفضّل إرسال التقرير بعد تأكيد الدفع.</p>
        )}
        {r.report_sent_at && <p className="mb-3 text-sm text-slate-500">أُرسل التقرير: {stamp(r.report_sent_at)}{prep.data ? ` · بواسطة ${prep.data.full_name}` : ""}</p>}
        <ActionForm action={sourcingReport} className="space-y-4">
          <input type="hidden" name="id" value={r.id} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="bg-[#0B1B3A] text-white">
                <th className="w-56 px-2 py-2 text-right">البيان</th>
                {[1, 2, 3].map((n) => <th key={n} className="px-2 py-2">المورد {n}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {SUPPLIER_FIELDS.map((f) => (
                  <tr key={f.key}>
                    <td className="bg-slate-50 px-2 py-1.5"><b className="block text-[#0B1B3A]">{f.ar}</b><span className="text-[10px] text-slate-400" dir="ltr">{f.en}</span></td>
                    {sups.map((s, i) => (
                      <td key={i} className="px-1.5 py-1">
                        <input name={`s${i}_${f.key}`} defaultValue={s[f.key] ?? ""} disabled={locked} className={inp} maxLength={f.key === "notes" ? 300 : 120} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">اترك عمود المورد فارغاً إذا كان عدد الموردين أقل من 3، ولن يظهر في التقرير.</p>

          <div className="grid gap-3 rounded-xl bg-[#FBF6EA] p-4 sm:grid-cols-2">
            <label className="text-sm"><b className="mb-1 block">المورد الموصى به *</b>
              <select name="recommended" defaultValue={r.recommended ?? ""} disabled={locked} className={inp}>
                <option value="">— اختر —</option>{[1, 2, 3].map((n) => <option key={n} value={n}>المورد {n}</option>)}
              </select>
            </label>
            <label className="text-sm"><b className="mb-1 block">السعر الإجمالي التقديري (CIF)</b>
              <input name="total_estimated" defaultValue={r.total_estimated ?? ""} disabled={locked} placeholder="مثال: 12,600 USD" className={inp} />
            </label>
            <label className="text-sm sm:col-span-2"><b className="mb-1 block">سبب التوصية</b>
              <textarea name="recommendation_reason" defaultValue={r.recommendation_reason ?? ""} disabled={locked} rows={2} maxLength={1000} className={inp} />
            </label>
            <label className="text-sm sm:col-span-2"><b className="mb-1 block">ملاحظات إضافية</b>
              <textarea name="recommendation_notes" defaultValue={r.recommendation_notes ?? ""} disabled={locked} rows={2} maxLength={1000} className={inp} />
            </label>
          </div>

          {!locked && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" name="intent" value="save" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">حفظ مسودة</button>
              <button type="submit" name="intent" value="send" className="rounded-lg bg-[#0B1B3A] px-4 py-2 text-sm font-bold text-[#E9C77B] hover:bg-[#13285A]">
                {r.report_sent_at ? "حفظ وإعادة إرسال التقرير PDF" : "حفظ وإرسال التقرير PDF للعميل"}
              </button>
              <span className="text-xs text-slate-500">يصل للعميل ملف PDF بالأقسام الستة ومعه أزرار: اعتماد التقرير · طلب عينات · التحدث مع موظف</span>
            </div>
          )}
        </ActionForm>
      </Card>

      {!["closed", "cancelled"].includes(r.status) && (
        <div className="mt-4 flex flex-wrap gap-2">
          <ActionForm action={sourcingStatus} confirm="إغلاق الطلب؟">
            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="closed" />
            <SaveButton label="إغلاق الطلب" variant="ghost" />
          </ActionForm>
          <ActionForm action={sourcingStatus} confirm="إلغاء الطلب؟">
            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value="cancelled" />
            <SaveButton label="إلغاء" variant="danger" />
          </ActionForm>
        </div>
      )}
    </>
  );
}

function Row({ k, v, ltr }: { k: string; v: string | number | null | undefined; ltr?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-slate-500">{k}:</dt>
      <dd className="font-bold" dir={ltr ? "ltr" : undefined}>{v === null || v === undefined || v === "" ? "—" : v}</dd>
    </div>
  );
}
