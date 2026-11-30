import { requireStaff } from "@/lib/auth/staff";
import { db } from "@/lib/supabase";
import { receiptUrls } from "@/lib/orders/payments";
import { AutoRefresh } from "../../live";
import { Empty, PageTitle, Tabs } from "../bits";
import { PaymentCard, type PaymentRow } from "./PaymentCard";

export default async function Payments({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await requireStaff();
  const { s = "pending_review" } = await searchParams;
  let q = db().from("payments")
    .select("*, orders(code, title, total_amount, customers(code, full_name, wa_id))")
    .order("created_at", { ascending: false }).limit(100);
  if (s !== "all") q = q.eq("status", s);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PaymentRow[];
  const urls = await receiptUrls(rows.map((r) => r.receipt_path).filter((x): x is string => !!x));

  return (
    <>
      <AutoRefresh ms={20000} />
      <PageTitle title="المدفوعات" hint="إيصالات التحويل البنكي التي يرسلها العملاء على واتساب. عند التأكيد ينتقل الطلب للمرحلة التالية ويصل للعميل إشعار." />
      <div className="mb-4">
        <Tabs base="/admin/payments" param="s" value={s} items={[["pending_review", "بانتظار المراجعة"], ["paid", "المؤكدة"], ["rejected", "المرفوضة"], ["all", "الكل"]]} />
      </div>
      {!rows.length ? <Empty>{s === "pending_review" ? "لا توجد إيصالات بانتظار المراجعة ✓" : "لا توجد مدفوعات."}</Empty> : (
        <div className="space-y-3">{rows.map((p) => <PaymentCard key={p.id} p={p} url={p.receipt_path ? urls.get(p.receipt_path) : undefined} />)}</div>
      )}
    </>
  );
}
