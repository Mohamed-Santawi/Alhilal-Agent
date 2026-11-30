import Link from "next/link";
import { paymentConfirm, paymentReject } from "../../panel-actions";
import { ActionForm, SaveButton } from "../../ui";
import { Badge, sar, stamp } from "../bits";

export type PaymentRow = {
  id: string; order_id: string; amount: number; status: string; receipt_path: string | null; receipt_mime: string | null;
  source: string | null; reject_reason: string | null; note: string | null; created_at: string; reviewed_at: string | null;
  orders?: { code: string; title: string | null; total_amount: number | null; customers: { code: string; full_name: string | null; wa_id: string } | null } | null;
};

const STATUS: Record<string, [string, "amber" | "green" | "red" | "gray"]> = {
  pending_review: ["بانتظار المراجعة", "amber"], paid: ["مؤكد", "green"], rejected: ["مرفوض", "red"], initiated: ["بدأ", "gray"],
};
const input = "w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-[#D4AF5A]";

export function PaymentCard({ p, url, showOrder = true }: { p: PaymentRow; url?: string; showOrder?: boolean }) {
  const [label, tone] = STATUS[p.status] ?? [p.status, "gray"];
  const o = p.orders;
  return (
    <div className="flex flex-wrap gap-4 rounded-2xl bg-white p-4 shadow-sm">
      <div className="w-36 shrink-0">
        {url && p.receipt_mime?.startsWith("image/") ? (
          <a href={url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="إيصال التحويل" className="h-44 w-36 rounded-lg border border-slate-200 object-cover" />
          </a>
        ) : url ? (
          <a href={url} target="_blank" rel="noreferrer" className="grid h-44 w-36 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-blue-700">📄 فتح PDF</a>
        ) : (
          <div className="grid h-44 w-36 place-items-center rounded-lg bg-slate-50 text-center text-xs text-slate-400">{p.source === "staff" ? "سُجّل يدوياً" : "بدون إيصال"}</div>
        )}
      </div>
      <div className="min-w-56 flex-1 space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={tone}>{label}</Badge>
          <span className="text-xs text-slate-400">{stamp(p.created_at)}</span>
        </div>
        {showOrder && o && (
          <p><Link href={`/admin/orders/${p.order_id}`} className="font-extrabold text-[#0B1B3A] hover:underline" dir="ltr">{o.code}</Link> · {o.customers?.full_name ?? o.customers?.code} <span className="text-slate-400" dir="ltr">+{o.customers?.wa_id}</span></p>
        )}
        {showOrder && o?.title && <p className="text-slate-600">{o.title}</p>}
        <p>المبلغ المطلوب: <b>{sar(o?.total_amount ?? p.amount)} ريال</b></p>
        {p.note && <p className="text-slate-600">📝 {p.note}</p>}
        {p.reject_reason && <p className="text-red-700">سبب الرفض: {p.reject_reason}</p>}
      </div>
      {p.status === "pending_review" && (
        <div className="flex w-full flex-col gap-2 sm:w-64">
          <ActionForm action={paymentConfirm} confirm="تأكيد استلام التحويل ونقل الطلب للمرحلة التالية؟" className="space-y-2">
            <input type="hidden" name="id" value={p.id} />
            <input name="note" placeholder="ملاحظة (اختياري)" className={input} />
            <SaveButton label="✓ تأكيد الدفع" />
          </ActionForm>
          <details className="rounded-lg bg-slate-50 p-2">
            <summary className="cursor-pointer text-sm text-red-700">رفض الإيصال</summary>
            <ActionForm action={paymentReject} className="mt-2 space-y-2">
              <input type="hidden" name="id" value={p.id} />
              <input name="reason" placeholder="السبب (يصل للعميل)" className={input} />
              <SaveButton label="رفض وإبلاغ العميل" variant="danger" />
            </ActionForm>
          </details>
        </div>
      )}
    </div>
  );
}
