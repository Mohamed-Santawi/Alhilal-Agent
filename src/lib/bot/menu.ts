import { db } from "../supabase";
import { wa } from "../whatsapp/send";

// 19 service rows > WhatsApp's 10-row limit → two levels: groups first, then services.
export const GROUPS = {
  sourcing:            { title: "التوريد والفحص",        desc: "تسعيرة، مصانع، توريد متكامل، فحص، دراسة خط إنتاج" },
  shipping_compliance: { title: "الشحن والامتثال",       desc: "شحن جزئي وحاويات، سابر، هيئة الغذاء والدواء، تخليص" },
  legal:               { title: "الخدمات القانونية",     desc: "استشارات جمركية: اللجان الجمركية ومخالفات الغذاء والدواء والاستيراد",
    intro: "⚖️ *الخدمات القانونية*\nتقديم الاستشارات الجمركية في قضايا اللجان الجمركية والاعتراض على مخالفات الهيئة العامة للغذاء والدواء ومخالفات الاستيراد والتصدير." },
  tech:                { title: "البرمجة والأتمتة",      desc: "مواقع ومتاجر إلكترونية، بوتات واتساب ذكية، أتمتة الأعمال",
    intro: "💻 *البرمجة والأتمتة*\nنصمم ونبرمج المواقع والمتاجر الإلكترونية، ونبني بوتات واتساب بالذكاء الاصطناعي، ونؤتمت أعمالك المتكررة." },
} as const;

/** Department that handles requests for each menu section (default routing otherwise). */
export const GROUP_DEPARTMENT: Partial<Record<GroupKey, string>> = { tech: "tech" };
export type GroupKey = keyof typeof GROUPS;

export const MENU_IDS = {
  group: (g: GroupKey) => `grp:${g}`,
  service: (key: string) => `svc:${key}`,
  quote: "act:quote",
  sourcing: "act:sourcing",
  myOrders: "act:my_orders",
  human: "act:human",
  menu: "act:menu",
  order: (orderId: string) => `order:${orderId}`,
};

/** Default "where next?" buttons under bot messages. */
export const NAV_BUTTONS = [
  { id: "act:menu", title: "القائمة الرئيسية" },
  { id: "act:my_orders", title: "طلباتي" },
  { id: "act:human", title: "التحدث مع موظف" },
];

export async function sendMainMenu(to: string, greeting: string) {
  return wa.list(to, greeting, "اختر الخدمة", [
    {
      title: "الخدمات",
      rows: [
        { id: MENU_IDS.quote, title: "حاسبة أسعار الشحن", description: "اعرف سعر شحنتك فوراً دون تسجيل" },
        { id: MENU_IDS.sourcing, title: "البحث عن مصنع وتوريد", description: "نبحث لك عن مصانع موثوقة في الصين ونرسل لك تقرير المقارنة" },
        ...(Object.keys(GROUPS) as GroupKey[]).map((g) => ({
          id: MENU_IDS.group(g), title: GROUPS[g].title, description: GROUPS[g].desc,
        })),
      ],
    },
    {
      title: "حسابي",
      rows: [
        { id: MENU_IDS.myOrders, title: "طلباتي", description: "الطلبات والفواتير والشحنات" },
        { id: MENU_IDS.human, title: "التحدث مع موظف" },
      ],
    },
  ]);
}

function priceLabel(s: { pricing: string; base_price: number | null; percentage: number | null }) {
  if (s.pricing === "fixed") return `${Number(s.base_price).toLocaleString("en")} ريال + الضريبة`;
  if (s.pricing === "percentage") return `${s.percentage}% من قيمة التوريد`;
  return "السعر حسب الطلب";
}

export async function sendGroupMenu(to: string, group: GroupKey) {
  const r = await db()
    .from("services")
    .select("key,name_ar,pricing,base_price,percentage")
    .eq("menu_group", group).eq("active", true)
    .order("sort_order");
  if (r.error) throw r.error;
  const g = GROUPS[group] as { title: string; intro?: string };
  return wa.list(to, g.intro ? `${g.intro}\n\nاختر الخدمة 👇` : `خدمات ${g.title}:`, "عرض الخدمات", [
    { title: GROUPS[group].title, rows: r.data.map((s) => ({ id: MENU_IDS.service(s.key), title: s.name_ar, description: priceLabel(s) })) },
  ]);
}
