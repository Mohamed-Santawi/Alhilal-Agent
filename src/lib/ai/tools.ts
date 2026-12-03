import { db } from "../supabase";
import { isTechService, sendTechLink } from "../bot/tech";
import { wa } from "../whatsapp/send";
import { getShippingSettings, listCategoryOptions, listContainerOptions, listMainCities } from "../shipping/repo";
import { createAndSendQuote } from "../shipping/quote-service";
import { FCL_SERVICES, PORTS } from "../shipping/pricing";
import { sendMainMenu } from "../bot/menu";
import { requestService, sendQuoteLink } from "../bot/quotes";
import { sendSourcingLink } from "../bot/sourcing";
import { customerOrdersData } from "../orders/orders";
import { saveLead } from "../bot/lead";
import { getBank, paymentInstructions, payButtons } from "../orders/bank";
import { startRegistration } from "../bot/registration-chat";
import { handoffToHuman } from "../bot/handoff";
import { classifyDepartment } from "./classify";
import { listDepartments } from "../bot/tasks";
import { logOutbound, setState, type Conversation, type Customer } from "../bot/repo";
import type { ToolDef } from "./openrouter";

export type ToolCtx = { customer: Customer; conv: Conversation; sent: boolean; stop: boolean };

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

export const TOOL_DEFS: ToolDef[] = [
  {
    type: "function",
    function: {
      name: "get_shipping_options",
      description: "معلومات الشحن الحالية: أنواع البضاعة (key) وطرق الشحن المتاحة لكل نوع، أسعار الوحدة، الحدود الدنيا، مدة الوصول، المدن الرئيسية ورسوم المناطق النائية، أنواع الحاويات وموانئ الوصول. استخدمها قبل estimate_shipping وللإجابة عن أسئلة المدة والتوصيل.",
      parameters: obj({}),
    },
  },
  {
    type: "function",
    function: {
      name: "estimate_shipping",
      description: "للشحن الجوي (air) أو البحري الجزئي (lcl) فقط: يحسب تسعيرة مبدئية بمحرك الأسعار الرسمي، ويحفظها، ويرسلها للعميل على واتساب مع زر «إكمال الطلب». الحاويات الكاملة لا تُسعّر هنا (أرسل send_calculator_link).",
      parameters: obj({
        kind: { type: "string", enum: ["air", "lcl"] },
        city: { type: "string", description: "مدينة التوصيل في السعودية" },
        items: {
          type: "array",
          description: "منتج لكل سطر؛ الشحنة قد تحتوي أكثر من منتج",
          items: obj({
            category_key: { type: "string", description: "key نوع البضاعة من get_shipping_options" },
            product: { type: "string", description: "اسم المنتج كما ذكره العميل" },
            specs: { type: "string", description: "للمنتجات الخاصة فقط: مواصفات المنتج كما ذكرها العميل (النوع، حجم العبوة، المكونات، الماركة…)" },
            cartons: {
              type: "array",
              description: "سطر لكل مقاس كرتونة",
              items: obj({
                qty: { type: "integer", description: "عدد الكراتين بهذا المقاس" },
                l: { type: "number", description: "الطول بالسنتيمتر" },
                w: { type: "number", description: "العرض بالسنتيمتر" },
                h: { type: "number", description: "الارتفاع بالسنتيمتر" },
                kg: { type: "number", description: "وزن الكرتونة الواحدة بالكيلو" },
              }, ["qty", "l", "w", "h", "kg"]),
            },
          }, ["category_key", "product", "cartons"]),
        },
      }, ["kind", "city", "items"]),
    },
  },
  {
    type: "function",
    function: { name: "list_services", description: "قائمة خدمات الشركة (غير الشحن) وأسعارها الحالية.", parameters: obj({}) },
  },
  {
    type: "function",
    function: { name: "send_calculator_link", description: "يرسل للعميل رابط حاسبة أسعار الشحن (نموذج يدخل فيه الكراتين بنفسه).", parameters: obj({}) },
  },
  {
    type: "function",
    function: { name: "send_sourcing_form", description: "يرسل رابط نموذج «البحث عن مصنع / توريد منتج»: للعميل الذي يريد أن نبحث له عن مصنع أو مورد موثوق في الصين، أو يريد الخدمة المتكاملة (البحث والتفاوض والمتابعة والشحن). ينهي ردك.", parameters: obj({}) },
  },
  {
    type: "function",
    function: {
      name: "send_main_menu",
      description: "يرسل قائمة الخدمات التفاعلية مع نص قصير فوقها، وينهي ردك (لا يُرسل بعدها أي نص). استخدمها للترحيب بالتحية.",
      parameters: obj({ text: { type: "string", description: "نص قصير يظهر فوق القائمة، مثل: أهلاً بك في هلال الشرق، كيف يمكننا مساعدتك؟" } }),
    },
  },
  {
    type: "function",
    function: {
      name: "start_registration",
      description: "عندما يقرر العميل بدء طلب خدمة (غير الشحن): إن كان مسجّلاً يُفتح طلب للفريق مباشرة، وإن لم يكن مسجّلاً يبدأ تسجيل بياناته ثم يُفتح الطلب تلقائياً.",
      parameters: obj({
        service_name: { type: "string", description: "اسم الخدمة التي يريد بدءها" },
        service_key: { type: "string", description: "مفتاح الخدمة (key) من list_services إن وُجد، مثل web_dev أو automation" },
      }, ["service_name"]),
    },
  },
  {
    type: "function",
    function: { name: "get_my_account", description: "بيانات العميل الحالي: رقم العميل، حالة التسجيل، آخر التسعيرات، وطلباته (رقم الطلب HA-ORD، مرحلته الحالية، كل مراحله، المبلغ). استخدمها عند السؤال عن طلب أو شحنة أو «وين وصلت شحنتي».", parameters: obj({}) },
  },
  {
    type: "function",
    function: {
      name: "save_customer_name",
      description: "التسجيل السريع: يحفظ اسم العميل (رقم جواله محفوظ تلقائياً من الواتساب). مطلوب قبل حساب أي سعر إذا لم يكن اسم العميل معروفاً.",
      parameters: obj({ name: { type: "string", description: "اسم العميل كما كتبه" } }, ["name"]),
    },
  },
  {
    type: "function",
    function: {
      name: "send_payment_details",
      description: "يرسل للعميل بيانات التحويل البنكي لطلب بانتظار الدفع، مع زر «رفع إيصال التحويل». استخدمه عندما يسأل العميل كيف يدفع، أو يريد إرسال إيصال التحويل.",
      parameters: obj({ order_code: { type: "string", description: "رقم الطلب HA-ORD-… (اختياري إذا كان لدى العميل طلب واحد بانتظار الدفع)" } }),
    },
  },
  {
    type: "function",
    function: {
      name: "handoff_to_human",
      description: "يحوّل المحادثة لموظف في القسم المناسب ويوقف الرد الآلي مؤقتاً.",
      parameters: obj({
        reason: { type: "string", description: "سبب التحويل باختصار، يظهر للموظف" },
        department: { type: "string", description: "مفتاح القسم المختص من «الأقسام» المذكورة في سياق المحادثة، حسب موضوع طلب العميل." },
      }, ["reason"]),
    },
  },
];

const n = (v: unknown) => Number(v ?? 0);

export async function runTool(name: string, rawArgs: string, ctx: ToolCtx): Promise<unknown> {
  let args: Record<string, unknown> = {};
  try { args = rawArgs ? JSON.parse(rawArgs) : {}; } catch { return { error: "invalid JSON arguments" }; }
  const { customer, conv } = ctx;

  switch (name) {
    case "get_shipping_options": {
      const t = new Date().toISOString();
      const [cats, containers, cities, settings, rates] = await Promise.all([
        listCategoryOptions(),
        listContainerOptions(),
        listMainCities(),
        getShippingSettings(),
        db().from("shipping_rates").select("category_key, mode, unit_price, min_qty").lte("effective_from", t).or(`effective_to.is.null,effective_to.gt.${t}`),
      ]);
      return {
        categories: cats.map((c) => ({
          key: c.key, name: c.name_ar, includes: c.hint_ar, kinds: c.kinds.filter((k) => k !== "fcl"),
          handling: c.handling === "special" ? "منتجات خاصة: لا يوجد سعر فوري؛ estimate_shipping يسجّل طلب تسعير ويتواصل الفريق (قد تُطلب مستندات هيئة الغذاء والدواء)"
            : c.handling === "fcl_only" ? "حاوية مستقلة فقط (لا جوي ولا LCL): أرسل send_calculator_link لطلب حاوية"
            : undefined,
          air_price_per_kg: n(rates.data?.find((r) => r.category_key === c.key && r.mode === "air")?.unit_price) || null,
          lcl_price_per_cbm: n(rates.data?.find((r) => r.category_key === c.key && r.mode === "sea")?.unit_price) || null,
        })),
        minimums: {
          air_kg: n(rates.data?.find((r) => r.mode === "air")?.min_qty) || null,
          lcl_cbm: n(rates.data?.find((r) => r.mode === "sea")?.min_qty) || null,
        },
        air_rule: `الأعلى بين الوزن الفعلي والوزن الحجمي (الطول×العرض×الارتفاع سم ÷ ${settings.air_volumetric_divisor})`,
        includes: "الجوي والبحري الجزئي LCL: السعر شامل التخليص والتوصيل من مستودعنا في الصين إلى باب العميل",
        mixed_shipment_pricing: settings.mixed_pricing === "highest" ? "الشحنة التي فيها أكثر من نوع تُحسب كلها بسعر النوع الأعلى" : "كل منتج يُحسب بسعر نوعه",
        transit: { air: settings.transit_air_ar, sea: settings.transit_sea_ar, note: settings.customs_notice_ar },
        delivery: cities.length
          ? { main_cities: cities, remote_fee_per_carton_sar: settings.remote_fee_per_carton ?? "يحدده الفريق", rule: "أي مدينة خارج القائمة تُعتبر نائية" }
          : { rule: "لا توجد رسوم إضافية للمدن حالياً" },
        full_containers: {
          types: containers.map((c) => ({ key: c.key, name: c.name_ar, note: c.hint_ar })),
          ports: PORTS.map((p) => p.name_ar),
          services: FCL_SERVICES.map((x) => x.name_ar),
          how: "لا يوجد سعر فوري للحاوية الكاملة: يعبّئ العميل طلب الحاوية من الحاسبة (المنتجات بالصور، ميناء الوصول، المدينة، عنوان المصنع في الصين، الخدمات) ويرد الفريق خلال 24 ساعة",
        },
        currency: "SAR, before 15% VAT",
      };
    }

    case "save_customer_name": {
      const r = await saveLead(customer.id, String(args.name ?? ""));
      if (!r.ok) return { error: r.error };
      customer.full_name = customer.full_name ?? r.name;
      return { saved: true, name: r.name };
    }

    case "estimate_shipping": {
      if (!customer.full_name) return { error: "need_name", note: "اطلب من العميل اسمه أولاً (تسجيل سريع)، ثم استدعِ save_customer_name، ثم أعد الحساب." };
      const kind = String(args.kind ?? "");
      if (kind !== "air" && kind !== "lcl") return { error: "الحاويات الكاملة تُطلب من الحاسبة: أرسل send_calculator_link" };
      const items = Array.isArray(args.items) ? (args.items as Record<string, unknown>[]) : [];
      const r = await createAndSendQuote({
        customerId: customer.id,
        kind,
        city: String(args.city ?? ""),
        items: items.map((i) => ({ category: String(i.category_key ?? ""), product: String(i.product ?? ""), cartons: (i.cartons as never) ?? [], ...(i.specs ? { specs: String(i.specs) } : {}) })),
      });
      if (!r.ok) return { error: r.error };
      ctx.sent = true;
      if (r.type !== "quote") {
        return {
          sent_to_customer: true, pricing_request: r.code,
          note: "منتجات خاصة بلا سعر فوري: وصل العميل تأكيد طلب التسعير، وسيتواصل الفريق خلال 24 ساعة. علّق بسطر واحد فقط.",
        };
      }
      return {
        sent_to_customer: true,
        quote_code: r.quote.code,
        total_sar_incl_vat: r.b.total,
        chargeable: `${r.b.chargeable} ${r.b.unit}`,
        min_applied: r.b.min_qty_applied,
        remote_city: r.b.remote.is_remote,
        prices_are_samples: r.samples,
        note: "التسعيرة الكاملة (مع مدة الوصول) وصلت العميل مع زر «إكمال الطلب». علّق بسطر واحد فقط.",
      };
    }

    case "list_services": {
      const r = await db().from("services").select("key, name_ar, description_ar, pricing, base_price, percentage, menu_group").eq("active", true).order("menu_group").order("sort_order");
      return (r.data ?? []).map((s) => ({
        key: s.key,
        name: s.name_ar,
        ...(s.description_ar ? { about: s.description_ar } : {}),
        ...(s.menu_group === "legal" ? { section: "الخدمات القانونية: تقديم الاستشارات الجمركية في قضايا اللجان الجمركية والاعتراض على مخالفات الهيئة العامة للغذاء والدواء ومخالفات الاستيراد والتصدير." } : {}),
        price: s.pricing === "fixed" ? `${n(s.base_price)} ريال + الضريبة` : s.pricing === "percentage" ? `${n(s.percentage)}% من قيمة التوريد` : "حسب الطلب (يسعّرها الفريق)",
      }));
    }

    case "send_sourcing_form":
      await sendSourcingLink(customer, conv);
      ctx.sent = true;
      ctx.stop = true;
      return { sent: true };

    case "send_calculator_link":
      await sendQuoteLink(customer, conv);
      ctx.sent = true;
      return { sent: true };

    case "send_main_menu":
    {
      const text = String(args.text ?? "").trim().slice(0, 300) || "أهلاً بك في هلال الشرق 🌙\nكيف يمكننا مساعدتك؟ اختر من القائمة 👇";
      await sendMainMenu(customer.wa_id, text);
      await logOutbound(conv.id, undefined, "interactive", `${text}\n[القائمة الرئيسية]`);
      ctx.sent = true;
      ctx.stop = true; // the menu is the whole reply
      return { sent: true };
    }

    case "start_registration":
    {
      const name = String(args.service_name ?? "خدمة");
      const key = /^[a-z0-9_]{2,40}$/.test(String(args.service_key ?? "")) ? String(args.service_key) : "agent";
      if (isTechService(key)) { // web dev / automation: short form (name + description), no full registration
        await sendTechLink(customer, conv, key);
        ctx.sent = true;
        ctx.stop = true;
        return { form_link_sent: true };
      }
      if (customer.registration_complete) {
        await requestService(customer, conv, key, name);
        ctx.sent = true;
        ctx.stop = true;
        return { service_request_created: true };
      }
      conv.state = { ...conv.state, pending_service: { key, name } };
      await setState(conv.id, conv.state);
      await startRegistration(customer, conv, `لبدء طلب *${String(args.service_name ?? "الخدمة")}*، نحتاج إلى تسجيل بياناتك مرة واحدة فقط.`);
      ctx.sent = true;
      ctx.stop = true; // registration owns the conversation now
      return { started: true };
    }

    case "get_my_account": {
      const q = await db().from("shipping_quotes").select("code, kind, total, status, valid_until, created_at")
        .eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(5);
      return {
        code: customer.code, name: customer.full_name, registered: customer.registration_complete,
        recent_quotes: (q.data ?? []).map((x) => ({ code: x.code, kind: x.kind, total_sar: n(x.total), status: x.status, valid_until: x.valid_until })),
        orders: await customerOrdersData(customer.id),
      };
    }

    case "send_payment_details": {
      const code = String(args.order_code ?? "").trim().toUpperCase();
      let q = db().from("orders").select("id, code, total_amount").eq("customer_id", customer.id).eq("status", "awaiting_payment").order("created_at", { ascending: false });
      if (code) q = q.eq("code", code);
      const r = await q.limit(2);
      if (!r.data?.length) return { error: code ? "لا يوجد طلب بهذا الرقم بانتظار الدفع" : "لا توجد طلبات بانتظار الدفع" };
      if (!code && r.data.length > 1) return { error: "لدى العميل أكثر من طلب بانتظار الدفع؛ اسأله عن رقم الطلب", orders: r.data.map((o) => o.code) };
      const o = r.data[0];
      const bank = await getBank();
      const text = paymentInstructions(o, bank);
      const sent = await wa.buttons(customer.wa_id, `🧾 الطلب ${o.code}\n\n${text}`, payButtons(o.id));
      await logOutbound(conv.id, sent.messages?.[0]?.id, "interactive", text);
      ctx.sent = true;
      ctx.stop = true;
      return { sent: true };
    }

    case "handoff_to_human":
    {
      const reason = String(args.reason ?? "طلب العميل");
      const depts = await listDepartments();
      // The model picks the department from the list in its context; if it didn't, classify the reason
      const dept = depts.some((d) => d.key === args.department) ? String(args.department) : await classifyDepartment(reason);
      await handoffToHuman(customer, conv, reason, dept);
    }
      ctx.sent = true;
      ctx.stop = true;
      return { done: true };

    default:
      return { error: `unknown tool ${name}` };
  }
}
