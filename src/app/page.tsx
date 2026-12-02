import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "هلال الشرق للتجارة | Hilal Alsharq Trading",
  description: "هلال الشرق للتجارة — استيراد وشحن من الصين إلى السعودية: شحن جوي وبحري حتى الباب، البحث عن المصانع والتوريد، والاستشارات الجمركية، وتصميم المواقع وأتمتة الأعمال.",
};

const WHATSAPP = "966550481873";
const PHONE = "+966 55 595 9362";       // business phone (same as in Meta Business)
const LANDLINE = "+966 13 820 4707";
const EMAIL = "alderbas777@gmail.com";

const SERVICES = [
  { icon: "✈️", title: "الشحن الجوي", text: "شحن سريع من مستودعاتنا في الصين إلى باب العميل في السعودية، مع التخليص الجمركي." },
  { icon: "🚢", title: "الشحن البحري", text: "شحن جزئي (LCL) وحاويات كاملة 20 و40 قدم ومبرّدة، من الصين إلى موانئ الدمام وجدة والرياض الجاف." },
  { icon: "🔎", title: "البحث عن المصانع والتوريد", text: "نبحث لك عن مصانع موثوقة، ونقارن العروض، ونتفاوض، ونتابع الإنتاج والجودة حتى الشحن." },
  { icon: "⚖️", title: "الاستشارات الجمركية", text: "الاستشارات في قضايا اللجان الجمركية، والاعتراض على مخالفات الهيئة العامة للغذاء والدواء ومخالفات الاستيراد والتصدير." },
  { icon: "💻", title: "تصميم وبرمجة المواقع", text: "مواقع الشركات والمتاجر الإلكترونية ولوحات التحكم والأنظمة الإدارية على الويب، سريعة ومتوافقة مع الجوال ومحركات البحث." },
  { icon: "🤖", title: "الأتمتة والبوتات الذكية", text: "بوتات واتساب بالذكاء الاصطناعي لخدمة العملاء والمبيعات، وأتمتة المهام المتكررة وربط أنظمتك ببعضها." },
];

export default function Home() {
  return (
    <div dir="rtl" lang="ar" className="min-h-screen bg-[#F8F6F0] text-slate-800">
      <header className="bg-[#0B1B3A] text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.png" alt="هلال الشرق للتجارة" width={52} height={52} className="h-[52px] w-[52px] rounded-xl border-2 border-[#D4AF5A] bg-[#FCF9F1]" />
            <div>
              <p className="text-lg font-bold text-[#E9C77B]">هلال الشرق للتجارة</p>
              <p className="text-xs tracking-wider text-[#C9A55A]" dir="ltr">HILAL ALSHARQ TRADING CO., LTD</p>
            </div>
          </div>
          <a href={`https://wa.me/${WHATSAPP}`} className="rounded-xl bg-[#D4AF5A] px-4 py-2 text-sm font-bold text-[#0B1B3A]">تواصل عبر واتساب</a>
        </div>
        <div className="mx-auto max-w-5xl px-5 pb-14 pt-8">
          <h1 className="text-3xl font-bold leading-snug md:text-4xl">الاستيراد والشحن من الصين إلى السعودية<br /><span className="text-[#E9C77B]">من المصنع حتى باب منزلك</span></h1>
          <p className="mt-4 max-w-2xl leading-8 text-slate-300">
            شحن جوي وبحري شامل التخليص الجمركي، والبحث عن المصانع الموثوقة، ومتابعة الطلب خطوة بخطوة عبر واتساب.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={`https://wa.me/${WHATSAPP}`} className="rounded-xl bg-gradient-to-l from-[#B8923B] to-[#E0BE6E] px-6 py-3 font-bold text-[#0B1B3A]">احسب سعر شحنتك</a>
            <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="rounded-xl border border-[#D4AF5A] px-6 py-3 font-bold text-[#E9C77B]" dir="ltr">{PHONE}</a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-12">
        <h2 className="mb-6 border-r-4 border-[#D4AF5A] pr-3 text-2xl font-bold text-[#0B1B3A]">خدماتنا</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {SERVICES.map((s) => (
            <div key={s.title} className="rounded-2xl border border-[#E8D9B0] bg-white p-5 shadow-sm">
              <div className="text-3xl">{s.icon}</div>
              <h3 className="mt-2 text-lg font-bold text-[#0B1B3A]">{s.title}</h3>
              <p className="mt-1 leading-7 text-slate-600">{s.text}</p>
            </div>
          ))}
        </div>

        <h2 className="mb-6 mt-12 border-r-4 border-[#D4AF5A] pr-3 text-2xl font-bold text-[#0B1B3A]">كيف نعمل</h2>
        <ol className="grid gap-3 md:grid-cols-4">
          {["تراسلنا على واتساب وتحسب سعر الشحن فوراً", "ترسل البضاعة لمستودعنا في الصين أو نوردها لك", "نشحن ونخلّص الجمارك ونتابعك بكل مرحلة", "تستلم شحنتك على باب منزلك"].map((t, i) => (
            <li key={t} className="rounded-2xl bg-white p-4 shadow-sm">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#0B1B3A] font-bold text-[#E9C77B]">{i + 1}</span>
              <p className="mt-2 leading-7">{t}</p>
            </li>
          ))}
        </ol>

        <section className="mt-12 rounded-2xl bg-[#0B1B3A] p-6 text-white">
          <h2 className="text-xl font-bold text-[#E9C77B]">تواصل معنا</h2>
          <ul className="mt-3 space-y-2 leading-7">
            <li>📍 الدمام — المملكة العربية السعودية</li>
            <li>📞 <a href={`tel:${PHONE.replace(/\s/g, "")}`} dir="ltr" className="underline">{PHONE}</a> · <a href={`tel:${LANDLINE.replace(/\s/g, "")}`} dir="ltr" className="underline">{LANDLINE}</a></li>
            <li>💬 واتساب: <a href={`https://wa.me/${WHATSAPP}`} dir="ltr" className="underline">+{WHATSAPP}</a></li>
            <li>✉️ <a href={`mailto:${EMAIL}`} dir="ltr" className="underline">{EMAIL}</a></li>
          </ul>
        </section>
      </main>

      <footer className="border-t border-[#E8D9B0] py-6 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} مؤسسة الهلال الشرق التجارية · <Link href="/privacy" className="underline">سياسة الخصوصية</Link>
      </footer>
    </div>
  );
}
