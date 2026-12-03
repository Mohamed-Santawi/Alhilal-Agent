import { db } from "../supabase";
import { wa } from "../whatsapp/send";

// 19 service rows > WhatsApp's 10-row limit → two levels: groups first, then services.
// WhatsApp lists are text-only: emoji are the "icons". Limits: row title ≤ 24, description ≤ 72.
export const GROUPS = {
  sourcing: {
    icon: "📦", title: "التوريد والفحص", desc: "تسعيرة منتج • توريد متكامل • فحص الجودة • دراسة خط إنتاج",
    intro: "📦 *التوريد والفحص*\nمن طلب التسعيرة حتى فحص البضاعة قبل الشحن، فريقنا في الصين يتابع معك كل التفاصيل ✅",
  },
  shipping_compliance: {
    // Full name «التخليص الجمركي والامتثال» is 25 chars — over WhatsApp's 24-char row-title limit, so the row uses a short form.
    icon: "🛃", title: "التخليص والامتثال", desc: "التخليص الجمركي • سابر • الغذاء والدواء • شحن جوي وبحري وحاويات",
    intro: "🛃 *التخليص الجمركي والامتثال*\nنتولى التخليص الجمركي وشهادات سابر وهيئة الغذاء والدواء، ونشحن بضاعتك من الصين حتى باب منزلك ✅",
  },
  legal: {
    icon: "⚖️", title: "الخدمات القانونية", desc: "استشارات جمركية • اللجان الجمركية • مخالفات الغذاء والاستيراد",
    intro: "⚖️ *الخدمات القانونية*\nتقديم الاستشارات الجمركية في قضايا اللجان الجمركية والاعتراض على مخالفات الهيئة العامة للغذاء والدواء ومخالفات الاستيراد والتصدير.",
  },
  tech: {
    icon: "💻", title: "البرمجة والأتمتة", desc: "مواقع ومتاجر إلكترونية • بوتات واتساب ذكية • أتمتة الأعمال",
    intro: "💻 *البرمجة والأتمتة* ✨\nنصمم ونبرمج المواقع والمتاجر الإلكترونية، ونبني بوتات واتساب بالذكاء الاصطناعي ترد على عملائك 24/7، ونؤتمت أعمالك المتكررة 🚀",
  },
} as const;
export type GroupKey = keyof typeof GROUPS;

/** Department that handles requests for each menu section (default routing otherwise). */
export const GROUP_DEPARTMENT: Partial<Record<GroupKey, string>> = { tech: "tech" };

/** Short, icon-led row titles for the WhatsApp list (the full name stays in the DB / admin). */
const SERVICE_ROW: Record<string, string> = {
  integrated_sourcing: "🤝 التوريد المتكامل",
  quote_request:       "💲 طلب تسعيرة منتج",
  factory_1:           "🏭 ربط بمصنع واحد موثوق",
  factory_3:           "📊 ربط بـ 3 مصانع موثوقة",
  production_study:    "📐 دراسة خط إنتاج",
  inspection_hilal:    "🔍 فحص المصانع والإنتاج",
  inspection_3rd:      "🛡️ فحص بطرف ثالث",
  shipping_lcl:        "✈️ شحن جوي / جزئي LCL",
  shipping_fcl:        "🚢 حاوية كاملة FCL",
  saber:               "📜 شهادات سابر SABER",
  sfda:                "🧪 هيئة الغذاء والدواء",
  customs:             "🛃 التخليص الجمركي",
  legal_consult:       "💬 استشارة قانونية",
  legal_contract:      "📝 صياغة العقود",
  legal_appeal:        "📄 لائحة استئناف",
  legal_defense:       "🛡️ مذكرة دفاع",
  legal_najiz:         "🏛️ رفع دعوى عبر ناجز",
  web_dev:             "🌐 تصميم وبرمجة المواقع",
  automation:          "🤖 البوتات والأتمتة",
};

/** Full wording for services whose name doesn't fit the 24-char title — shown in the row description before the price. */
const SERVICE_DESC: Record<string, string> = {
  factory_1:        "ربط العميل مع مصنع واحد موثوق",
  factory_3:        "ربط العميل مع 3 مصانع موثوقة",
  inspection_hilal: "فحص المصانع والإنتاج داخل مقاطعة غواندونغ",
};

/** Row titles carry an emoji; strip it when the title is echoed back as the service name. */
export const stripIcon = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, "").trim();

/** First-contact welcome (shown above the main menu). */
export const WELCOME_NEW = [
  "أهلاً وسهلاً بك في *هلال الشرق للتجارة* 🌙",
  "شريكك الموثوق للاستيراد من الصين 🇨🇳 إلى السعودية 🇸🇦",
  "",
  "🧮 احسب سعر شحنتك فوراً",
  "🏭 نبحث لك عن المصانع الموثوقة",
  "🚢 شحن جوي وبحري حتى باب منزلك",
  "💻 برمجة المواقع وبوتات واتساب الذكية",
  "",
  "اضغط *اختر الخدمة* بالأسفل، أو اكتب سؤالك مباشرة 👇",
].join("\n");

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
  return wa.list(to, greeting, "✨ اختر الخدمة", [
    {
      title: "🌙 خدماتنا",
      rows: [
        { id: MENU_IDS.quote, title: "🧮 حاسبة أسعار الشحن", description: "⚡ احسب سعر شحنتك فوراً وبدون تسجيل" },
        { id: MENU_IDS.sourcing, title: "🏭 البحث عن مصنع وتوريد", description: "🔎 مصانع موثوقة في الصين + تقرير مقارنة بين العروض" },
        ...(Object.keys(GROUPS) as GroupKey[]).map((g) => ({
          id: MENU_IDS.group(g), title: `${GROUPS[g].icon} ${GROUPS[g].title}`, description: GROUPS[g].desc,
        })),
      ],
    },
    {
      title: "👤 حسابي",
      rows: [
        { id: MENU_IDS.myOrders, title: "📋 طلباتي", description: "الطلبات والفواتير ومتابعة الشحنات" },
        { id: MENU_IDS.human, title: "🎧 التحدث مع موظف", description: "فريقنا جاهز لخدمتك" },
      ],
    },
  ]);
}

function priceLabel(s: { pricing: string; base_price: number | null; percentage: number | null }) {
  if (s.pricing === "fixed") return `💰 ${Number(s.base_price).toLocaleString("en")} ريال + الضريبة`;
  if (s.pricing === "percentage") return `💰 ${s.percentage}% من قيمة التوريد`;
  return "📝 السعر حسب الطلب — عرض سعر خلال 24 ساعة";
}

export async function sendGroupMenu(to: string, group: GroupKey) {
  const r = await db()
    .from("services")
    .select("key,name_ar,pricing,base_price,percentage")
    .eq("menu_group", group).eq("active", true)
    .order("sort_order");
  if (r.error) throw r.error;
  const g = GROUPS[group];
  return wa.list(to, `${g.intro}\n\nاختر الخدمة المناسبة لك 👇`, "📋 عرض الخدمات", [
    { title: `${g.icon} ${g.title}`, rows: r.data.map((s) => ({ id: MENU_IDS.service(s.key), title: SERVICE_ROW[s.key] ?? `▫️ ${s.name_ar}`, description: SERVICE_DESC[s.key] ? `${SERVICE_DESC[s.key]} • ${priceLabel(s)}` : priceLabel(s) })) },
  ]);
}
