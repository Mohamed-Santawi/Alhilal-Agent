import Link from "next/link";
import { requireStaff } from "@/lib/auth/staff";
import { db } from "@/lib/supabase";
import { SOURCING_STATUS_AR, SOURCING_TONE, type SourcingProduct, type SourcingStatus } from "@/lib/sourcing/types";
import { Badge, Empty, PageTitle, Tabs, when } from "../bits";

export default async function SourcingList({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireStaff();
  const { s = "active" } = await searchParams;
  let q = db().from("sourcing_requests")
    .select("id, code, status, service_key, products, client_name, next_step, created_at, report_sent_at, customers(code, wa_id), services(name_ar)")
    .order("created_at", { ascending: false }).limit(150);
  if (s === "active") q = q.in("status", ["submitted", "in_progress"]);
  else if (s !== "all") q = q.eq("status", s);
  const { data, error } = await q;
  if (error) throw error;

  return (
    <>
      <PageTitle title="طلبات التوريد (البحث عن مصنع)" hint="يعبّئ العميل الأقسام 1 و2 و3 من الرابط، ويعبّئ الفريق القسمين 4 و5 هنا (والقسم 6 اعتماد العميل)، ثم يُرسل التقرير PDF كاملاً على الواتساب." />
      <div className="mb-4">
        <Tabs base="/admin/sourcing" param="s" value={s} items={[["active", "قيد العمل"], ["in_progress", "مدفوعة — جارٍ البحث"], ["submitted", "بانتظار الدفع"], ["report_sent", "أُرسل التقرير"], ["approved", "معتمدة"], ["all", "الكل"]]} />
      </div>
      {!data?.length ? <Empty>لا توجد طلبات.</Empty> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>{["الرقم", "العميل", "الخدمة", "المنتجات", "الحالة", "التاريخ"].map((h) => <th key={h} className="px-3 py-2 text-right font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((x) => {
                const st = x.status as SourcingStatus;
                const svc = x.services as unknown as { name_ar: string } | null;
                return (
                  <tr key={x.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2"><Link href={`/admin/sourcing/${x.id}`} className="font-bold text-[#0B1B3A] hover:underline" dir="ltr">{x.code}</Link></td>
                    <td className="px-3 py-2">{x.client_name ?? "—"}</td>
                    <td className="px-3 py-2 text-xs">{svc?.name_ar ?? x.service_key}</td>
                    <td className="max-w-56 truncate px-3 py-2 text-slate-600">{((x.products as SourcingProduct[]) ?? []).map((p) => p.name).join("، ")}</td>
                    <td className="px-3 py-2">
                      <Badge tone={SOURCING_TONE[st]}>{SOURCING_STATUS_AR[st]}</Badge>{" "}
                      {x.next_step === "integrated" && <Badge tone="green">يريد الخدمة المتكاملة</Badge>}
                      {x.next_step === "samples" && <Badge tone="blue">طلب عينات</Badge>}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-500">{when(x.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
