import type { Metadata } from "next";
import { peekFormToken } from "@/lib/forms/tokens";
import { db } from "@/lib/supabase";
import { getShippingSettings } from "@/lib/shipping/repo";
import { getSourcing, sourcingServices } from "@/lib/sourcing/service";
import { Shell } from "../register/Shell";
import SourcingForm, { type Initial } from "./SourcingForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلب دراسة وتوريد منتج | هلال الشرق للتجارة",
  robots: { index: false, follow: false },
};

export default async function SourcingPage({ searchParams }: { searchParams: Promise<{ t?: string; r?: string }> }) {
  const { t = "", r = "" } = await searchParams;
  const tok = await peekFormToken(t, "sourcing");
  if (!tok) {
    return (
      <Shell>
        <div className="text-center py-6">
          <div className="text-5xl mb-4">⏳</div>
          <h2 className="text-xl font-bold text-[#0B1B3A] mb-2">انتهت صلاحية الرابط</h2>
          <p className="text-slate-600 leading-7">يرجى العودة إلى محادثة الواتساب واختيار «البحث عن مصنع / توريد منتج» من القائمة، وسيصلك رابط جديد.</p>
        </div>
      </Shell>
    );
  }

  const [svc, settings, cust, existing] = await Promise.all([
    sourcingServices(),
    getShippingSettings(),
    db().from("customers").select("code, registration_complete, full_name, wa_id, email").eq("id", tok.customer_id).single(),
    /^[0-9a-f-]{36}$/i.test(r) ? getSourcing(r) : Promise.resolve(null),
  ]);
  const edit = existing && existing.customer_id === tok.customer_id && ["submitted", "in_progress"].includes(existing.status) ? existing : null;

  const initial: Initial = edit
    ? {
        id: edit.id, code: edit.code, service_key: edit.service_key, locked_service: !!edit.order_id,
        client_name: edit.client_name ?? "", client_email: edit.client_email ?? "", client_location: edit.client_location ?? "",
        products: edit.products, customization: edit.customization ?? "", quality: edit.quality ?? "",
        delivery_time: edit.delivery_time ?? "", notes: edit.notes ?? "",
        samples: edit.samples === null ? "" : edit.samples ? "yes" : "no", samples_count: edit.samples_count ? String(edit.samples_count) : "",
        other_notes: edit.other_notes ?? "",
      }
    : {
        id: null, code: null, service_key: svc.options[0]?.key ?? "factory_1", locked_service: false,
        client_name: cust.data?.full_name ?? "", client_email: cust.data?.email ?? "", client_location: "",
        products: [], customization: "", quality: "", delivery_time: "", notes: "", samples: "", samples_count: "", other_notes: "",
      };

  return (
    <Shell code={cust.data?.registration_complete ? cust.data.code : undefined}>
      <SourcingForm
        token={t}
        phone={cust.data?.wa_id ? `+${cust.data.wa_id}` : ""}
        services={svc.options}
        vat={settings.vat_rate}
        days={settings.sourcing_days_ar}
        commission={svc.commission}
        initial={initial}
      />
    </Shell>
  );
}
