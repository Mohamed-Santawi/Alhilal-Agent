import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "@fontsource/tajawal/400.css";
import "@fontsource/tajawal/500.css";
import "@fontsource/tajawal/700.css";
import "@fontsource/tajawal/800.css";

export const metadata: Metadata = {
  title: "هلال الشرق للتجارة | Hilal Alsharq Trading",
  description: "هلال الشرق للتجارة — استيراد وشحن من الصين إلى السعودية: شحن جوي وبحري حتى الباب، البحث عن المصانع والتوريد، والاستشارات الجمركية، وتصميم المواقع وأتمتة الأعمال.",
};

const WHATSAPP = "966550481873";
const PHONE = "+966 55 595 9362";       // business phone (same as in Meta Business)
const LANDLINE = "+966 13 820 4707";
const EMAIL = "alderbas777@gmail.com";

const wa = (text: string) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;

/* ---------- Icons (inline SVG, stroke = currentColor) ---------- */
function Icon({ children, className = "h-7 w-7" }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  );
}
const I = {
  plane: <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />,
  ship: (<>
    <path d="M12 10.2V14" /><path d="M12 2v3" /><path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
    <path d="M19.4 20A11.6 11.6 0 0 0 21 14l-8.2-3.6a2 2 0 0 0-1.6 0L3 14a11.6 11.6 0 0 0 2.8 7.8" />
    <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
  </>),
  factory: (<>
    <path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
    <path d="M17 18h1" /><path d="M12 18h1" /><path d="M7 18h1" />
  </>),
  scale: (<>
    <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" /><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
    <path d="M7 21h10" /><path d="M12 3v18" /><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
  </>),
  code: (<>
    <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" />
    <path d="m10 8-2 2 2 2" /><path d="m14 8 2 2-2 2" />
  </>),
  bot: (<>
    <path d="M12 8V4H8" /><rect x="4" y="8" width="16" height="12" rx="2" />
    <path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" />
  </>),
  check: <path d="M20 6 9 17l-5-5" />,
  chat: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  arrow: <path d="m12 19-7-7 7-7M19 12H5" />,
  pin: (<><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>),
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />,
  mail: (<><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></>),
};

type Service = { icon: ReactNode; title: string; text: string; points: string[]; ask: string };

const IMPORT: Service[] = [
  { icon: I.plane, title: "الشحن الجوي", text: "شحن سريع من مستودعاتنا في الصين إلى باب العميل في السعودية، شامل التخليص الجمركي.",
    points: ["تسعيرة فورية عبر واتساب", "شامل التخليص والتوصيل للباب", "متابعة الشحنة مرحلة بمرحلة"], ask: "أريد حساب سعر شحن جوي" },
  { icon: I.ship, title: "الشحن البحري", text: "شحن جزئي (LCL) وحاويات كاملة 20 و40 قدم ومبرّدة إلى موانئ الدمام وجدة والرياض الجاف.",
    points: ["شحن جزئي بالمتر المكعب", "حاويات كاملة ومبرّدة", "مناسب للكميات الكبيرة"], ask: "أريد عرض سعر شحن بحري" },
  { icon: I.factory, title: "البحث عن المصانع والتوريد", text: "نبحث لك عن مصانع موثوقة، ونقارن العروض، ونتفاوض، ونتابع الإنتاج والجودة حتى الشحن.",
    points: ["تقرير مقارنة بين المصانع", "طلب عينات قبل الإنتاج", "إدارة التوريد المتكاملة"], ask: "أريد البحث عن مصنع في الصين" },
  { icon: I.scale, title: "الاستشارات الجمركية", text: "استشارات في قضايا اللجان الجمركية، والاعتراض على مخالفات الغذاء والدواء والاستيراد والتصدير.",
    points: ["قضايا اللجان الجمركية", "مخالفات هيئة الغذاء والدواء", "مخالفات الاستيراد والتصدير"], ask: "أريد استشارة جمركية" },
];

const TECH: Service[] = [
  { icon: I.code, title: "تصميم وبرمجة المواقع", text: "مواقع الشركات والمتاجر الإلكترونية ولوحات التحكم والأنظمة الإدارية على الويب.",
    points: ["تصميم عصري متوافق مع الجوال", "متاجر إلكترونية وبوابات دفع", "لوحات تحكم وأنظمة إدارية"], ask: "أريد تصميم موقع / متجر إلكتروني" },
  { icon: I.bot, title: "الأتمتة والبوتات الذكية", text: "بوتات واتساب بالذكاء الاصطناعي لخدمة العملاء والمبيعات، وأتمتة المهام المتكررة.",
    points: ["بوت واتساب يرد على عملائك 24/7", "أتمتة المهام وربط الأنظمة", "تقارير وتنبيهات تلقائية"], ask: "أريد بوت واتساب / أتمتة لأعمالي" },
];

function ServiceCard({ s, dark = false }: { s: Service; dark?: boolean }) {
  return (
    <article className={`group relative flex flex-col overflow-hidden rounded-3xl p-6 transition duration-300 hover:-translate-y-1.5 ${
      dark
        ? "border border-white/10 bg-white/[0.04] backdrop-blur hover:border-[#D4AF5A]/60 hover:bg-white/[0.07]"
        : "border border-[#EADFC2] bg-white shadow-[0_2px_10px_rgba(11,27,58,0.05)] hover:border-[#D4AF5A] hover:shadow-[0_18px_40px_-12px_rgba(11,27,58,0.25)]"
    }`}>
      {/* gold corner glow */}
      <div className="pointer-events-none absolute -left-16 -top-16 h-40 w-40 rounded-full bg-[#D4AF5A]/0 blur-2xl transition duration-500 group-hover:bg-[#D4AF5A]/20" />

      <div className={`relative grid h-14 w-14 place-items-center rounded-2xl transition duration-300 group-hover:scale-110 group-hover:rotate-[-4deg] ${
        dark ? "bg-gradient-to-br from-[#E9C77B] to-[#B8923B] text-[#0B1B3A]" : "bg-[#0B1B3A] text-[#E9C77B] group-hover:bg-gradient-to-br group-hover:from-[#E9C77B] group-hover:to-[#B8923B] group-hover:text-[#0B1B3A]"
      }`}>
        <Icon>{s.icon}</Icon>
      </div>

      <h3 className={`relative mt-5 text-xl font-extrabold ${dark ? "text-white" : "text-[#0B1B3A]"}`}>{s.title}</h3>
      <p className={`relative mt-2 leading-7 ${dark ? "text-slate-300" : "text-slate-600"}`}>{s.text}</p>

      <ul className="relative mt-4 space-y-2">
        {s.points.map((p) => (
          <li key={p} className={`flex items-center gap-2 text-sm ${dark ? "text-slate-200" : "text-slate-700"}`}>
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#D4AF5A]/20 text-[#B8923B]"><Icon className="h-3.5 w-3.5">{I.check}</Icon></span>
            {p}
          </li>
        ))}
      </ul>

      <a href={wa(s.ask)} target="_blank" rel="noopener noreferrer"
        className={`relative mt-6 inline-flex items-center gap-2 self-start text-sm font-bold transition group-hover:gap-3 ${dark ? "text-[#E9C77B]" : "text-[#B8923B]"}`}>
        اطلب الخدمة
        <Icon className="h-4 w-4">{I.arrow}</Icon>
      </a>
    </article>
  );
}

function SectionTitle({ kicker, title, sub, dark = false }: { kicker: string; title: string; sub?: string; dark?: boolean }) {
  return (
    <div className="mb-8 text-center">
      <span className="inline-block rounded-full border border-[#D4AF5A]/50 bg-[#D4AF5A]/10 px-4 py-1 text-xs font-bold tracking-wide text-[#B8923B]">{kicker}</span>
      <h2 className={`mt-3 text-3xl font-extrabold md:text-4xl ${dark ? "text-white" : "text-[#0B1B3A]"}`}>{title}</h2>
      <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-gradient-to-l from-[#B8923B] to-[#E9C77B]" />
      {sub && <p className={`mx-auto mt-4 max-w-2xl leading-8 ${dark ? "text-slate-300" : "text-slate-600"}`}>{sub}</p>}
    </div>
  );
}

export default function Home() {
  return (
    <div dir="rtl" lang="ar" className="min-h-screen bg-[#F8F6F0] text-slate-800" style={{ fontFamily: "Tajawal, system-ui, sans-serif" }}>
      {/* ---------- Hero ---------- */}
      <header className="relative overflow-hidden bg-[#0B1B3A] text-white">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#E9C77B_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#D4AF5A]/20 blur-3xl" />
        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.png" alt="هلال الشرق للتجارة" width={52} height={52} className="h-[52px] w-[52px] rounded-xl border-2 border-[#D4AF5A] bg-[#FCF9F1]" />
            <div>
              <p className="text-lg font-bold text-[#E9C77B]">هلال الشرق للتجارة</p>
              <p className="text-xs tracking-wider text-[#C9A55A]" dir="ltr">HILAL ALSHARQ TRADING CO., LTD</p>
            </div>
          </div>
          <a href={`https://wa.me/${WHATSAPP}`} className="hidden items-center gap-2 rounded-xl bg-[#D4AF5A] px-4 py-2 text-sm font-bold text-[#0B1B3A] transition hover:bg-[#E9C77B] sm:inline-flex">
            <Icon className="h-4 w-4">{I.chat}</Icon> تواصل عبر واتساب
          </a>
        </div>
        <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-10">
          <h1 className="text-3xl font-extrabold leading-snug md:text-5xl md:leading-tight">الاستيراد والشحن من الصين إلى السعودية<br /><span className="bg-gradient-to-l from-[#B8923B] to-[#F2D894] bg-clip-text text-transparent">من المصنع حتى باب منزلك</span></h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
            شحن جوي وبحري شامل التخليص الجمركي، والبحث عن المصانع الموثوقة، ومتابعة الطلب خطوة بخطوة عبر واتساب.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={wa("أريد حساب سعر شحنتي")} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#B8923B] to-[#E0BE6E] px-6 py-3 font-bold text-[#0B1B3A] shadow-lg shadow-[#D4AF5A]/20 transition hover:scale-[1.03]">
              <Icon className="h-5 w-5">{I.chat}</Icon> احسب سعر شحنتك
            </a>
            <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="rounded-xl border border-[#D4AF5A] px-6 py-3 font-bold text-[#E9C77B] transition hover:bg-[#D4AF5A]/10" dir="ltr">{PHONE}</a>
          </div>
        </div>
      </header>

      <main>
        {/* ---------- Import & trade services ---------- */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <SectionTitle kicker="خدماتنا" title="كل ما تحتاجه للاستيراد من الصين" sub="من البحث عن المصنع حتى وصول البضاعة لباب منزلك، فريق واحد يتابع معك كل خطوة." />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {IMPORT.map((s) => <ServiceCard key={s.title} s={s} />)}
          </div>
        </section>

        {/* ---------- Tech services (dark band) ---------- */}
        <section className="relative overflow-hidden bg-[#0B1B3A] py-16">
          <div className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(#E9C77B_1px,transparent_1px),linear-gradient(90deg,#E9C77B_1px,transparent_1px)] [background-size:40px_40px]" />
          <div className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-[#D4AF5A]/15 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-5">
            <SectionTitle dark kicker="جديد ✨" title="البرمجة والأتمتة" sub="حلول رقمية تكبّر أعمالك: مواقع ومتاجر احترافية، وبوتات ذكية ترد على عملائك على مدار الساعة." />
            <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
              {TECH.map((s) => <ServiceCard key={s.title} s={s} dark />)}
            </div>
          </div>
        </section>

        {/* ---------- How we work ---------- */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <SectionTitle kicker="خطوات بسيطة" title="كيف نعمل" />
          <ol className="grid gap-5 md:grid-cols-4">
            {["تراسلنا على واتساب وتحسب سعر الشحن فوراً", "ترسل البضاعة لمستودعنا في الصين أو نوردها لك", "نشحن ونخلّص الجمارك ونتابعك بكل مرحلة", "تستلم شحنتك على باب منزلك"].map((t, i) => (
              <li key={t} className="relative rounded-3xl border border-[#EADFC2] bg-white p-6 text-center shadow-[0_2px_10px_rgba(11,27,58,0.05)]">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-[#E9C77B] to-[#B8923B] text-lg font-extrabold text-[#0B1B3A]">{i + 1}</span>
                <p className="mt-4 font-medium leading-7 text-[#0B1B3A]">{t}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------- Contact ---------- */}
        <section className="mx-auto max-w-6xl px-5 pb-16">
          <div className="relative overflow-hidden rounded-3xl bg-[#0B1B3A] p-8 text-white md:p-10">
            <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#D4AF5A]/20 blur-3xl" />
            <div className="relative grid items-center gap-8 md:grid-cols-2">
              <div>
                <h2 className="text-2xl font-extrabold text-[#E9C77B] md:text-3xl">تواصل معنا</h2>
                <p className="mt-2 leading-8 text-slate-300">فريقنا جاهز للرد على استفساراتك وتقديم عرض السعر المناسب لك.</p>
                <a href={`https://wa.me/${WHATSAPP}`} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-[#B8923B] to-[#E0BE6E] px-6 py-3 font-bold text-[#0B1B3A] transition hover:scale-[1.03]">
                  <Icon className="h-5 w-5">{I.chat}</Icon> ابدأ المحادثة على واتساب
                </a>
              </div>
              <ul className="space-y-3">
                {[
                  { icon: I.pin, node: <>الدمام — المملكة العربية السعودية</> },
                  { icon: I.phone, node: <><a href={`tel:${PHONE.replace(/\s/g, "")}`} dir="ltr" className="hover:text-[#E9C77B]">{PHONE}</a> · <a href={`tel:${LANDLINE.replace(/\s/g, "")}`} dir="ltr" className="hover:text-[#E9C77B]">{LANDLINE}</a></> },
                  { icon: I.chat, node: <a href={`https://wa.me/${WHATSAPP}`} dir="ltr" className="hover:text-[#E9C77B]">+{WHATSAPP}</a> },
                  { icon: I.mail, node: <a href={`mailto:${EMAIL}`} dir="ltr" className="hover:text-[#E9C77B]">{EMAIL}</a> },
                ].map((c, i) => (
                  <li key={i} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#D4AF5A]/15 text-[#E9C77B]"><Icon className="h-5 w-5">{c.icon}</Icon></span>
                    <span className="text-slate-200">{c.node}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E8D9B0] py-6 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} مؤسسة الهلال الشرق التجارية · <Link href="/privacy" className="underline">سياسة الخصوصية</Link>
      </footer>

      {/* floating WhatsApp button */}
      <a href={`https://wa.me/${WHATSAPP}`} aria-label="واتساب"
        className="fixed bottom-5 left-5 z-50 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-white shadow-xl shadow-black/20 transition hover:scale-110">
        <Icon className="h-7 w-7">{I.chat}</Icon>
      </a>
    </div>
  );
}
