import type { Metadata } from "next";
import { peekFormToken } from "@/lib/forms/tokens";
import { db } from "@/lib/supabase";
import { TECH_SERVICES, isTechService } from "@/lib/bot/tech";
import { Shell } from "../register/Shell";
import TechForm from "./TechForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "طلب خدمة برمجة / أتمتة | هلال الشرق للتجارة",
  robots: { index: false, follow: false },
};

export default async function TechPage({ searchParams }: { searchParams: Promise<{ t?: string; s?: string }> }) {
  const { t = "", s = "" } = await searchParams;
  const tok = await peekFormToken(t, "tech");
  if (!tok) {
    return (
      <Shell>
        <div className="py-6 text-center">
          <div className="mb-4 text-5xl">⏳</div>
          <h2 className="mb-2 text-xl font-bold text-[#0B1B3A]">انتهت صلاحية الرابط</h2>
          <p className="leading-7 text-slate-600">يرجى العودة إلى محادثة الواتساب واختيار «البرمجة والأتمتة» من القائمة، وسيصلك رابط جديد.</p>
        </div>
      </Shell>
    );
  }
  const cust = (await db().from("customers").select("full_name, wa_id").eq("id", tok.customer_id).single()).data;
  const services = Object.entries(TECH_SERVICES).map(([key, v]) => ({ key, ...v }));
  return (
    <Shell>
      <TechForm
        token={t}
        phone={cust?.wa_id && /^\d+$/.test(cust.wa_id) ? `+${cust.wa_id}` : ""}
        initialName={cust?.full_name ?? ""}
        initialService={isTechService(s) ? s : "web_dev"}
        services={services}
      />
    </Shell>
  );
}
