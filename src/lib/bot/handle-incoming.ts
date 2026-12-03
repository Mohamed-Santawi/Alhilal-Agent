import type { Inbound } from "../whatsapp/types";
import { wa } from "../whatsapp/send";
import { getOrCreateConversation, getOrCreateCustomer, logInbound, logOutbound, setState } from "./repo";
import { isTechService, sendTechLink } from "./tech";
import { GROUPS, MENU_IDS, sendGroupMenu, sendMainMenu, stripIcon, WELCOME_NEW, type GroupKey } from "./menu";
import { registrationSummary, saveRegistration } from "./registration";
import { handleChatRegistration, startRegistration } from "./registration-chat";
import { onRegistered, proceedWithQuote, QUOTE_IDS, requestService, sendMyOrders, sendOrderDetail, sendQuoteDetail, sendQuoteLink } from "./quotes";
import { backToBot, handoffToHuman, isHumanMode, requestHuman, routePendingHandoff } from "./handoff";
import { listDepartments } from "./tasks";
import { agentEnabled, runAgent } from "../ai/agent";
import { confirmCandidate, handleReceiptMedia, startReceipt } from "../orders/payments";
import { handleSourcingButton, sendSourcingLink, SOURCING_MENU_ID } from "./sourcing";
import { isSourcingService } from "../sourcing/types";

/**
 * Quote first, register later:
 * - Anyone can browse the menu and use the shipping price calculator.
 * - Registration is asked only when the customer proceeds with a quote or starts a service.
 * - Free text goes to the AI agent (if OPENROUTER_API_KEY is set), otherwise the menu.
 */
export async function handleIncoming(msg: Inbound) {
  const { customer, isNew } = await getOrCreateCustomer(msg.waId);
  const conv = await getOrCreateConversation(customer.id);

  const firstTime = await logInbound(conv.id, msg);
  if (!firstTime) return; // WhatsApp retry — already handled

  wa.markRead(msg.waMessageId).catch(() => {});

  if (await isHumanMode(conv)) {
    // The customer can leave the staff chat: «العودة للمساعد الآلي», or any menu/order button they tap
    const tapped = msg.replyId ?? "";
    const word = (msg.text ?? "").replace(/[\s.!؟?]+/g, "");
    const wantsBot = tapped === "act:bot" || /^(القائمة|القائمه|قائمه|قائمة)$/.test(word) ||
      (tapped && !tapped.startsWith("opt:") && tapped !== "act:human" && !tapped.startsWith("dept:"));
    if (!wantsBot) return; // a staff member owns this chat; bot stays silent until it expires
    await backToBot(conv);
    if (tapped === "act:bot" || !tapped) {
      await sendMainMenu(msg.waId, "عدت إلى المساعد الآلي 🤖 كيف يمكننا مساعدتك؟");
      return logOutbound(conv.id, undefined, "interactive", "[عاد العميل إلى المساعد الآلي — القائمة الرئيسية]");
    }
    // otherwise: carry on and handle the button they tapped
  }

  const reply = async (text: string) => {
    const r = await wa.text(msg.waId, text);
    await logOutbound(conv.id, r.messages?.[0]?.id, "text", text);
  };
  const id = msg.replyId ?? "";

  // --- 1. Registration Flow submitted ---
  if (msg.flowResponse && typeof msg.flowResponse.flow_token === "string" && msg.flowResponse.flow_token.startsWith("reg:")) {
    const res = await saveRegistration(customer, conv, msg.flowResponse);
    if (res.ok) {
      await reply(registrationSummary(res.customer));
      return onRegistered(res.customer);
    }
    if (res.reason === "invalid") {
      await reply(`⚠️ توجد بيانات ناقصة أو غير صحيحة:\n• ${res.missing?.join("\n• ")}\n\nنرجو تعبئة النموذج مرة أخرى.`);
    }
    return startRegistration(customer, conv, "يرجى فتح النموذج وإكمال بياناتك 👇");
  }

  // --- 2. Chat registration in progress → it owns the conversation until done or cancelled ---
  if (!customer.registration_complete && (await handleChatRegistration(customer, conv, msg))) return;

  // --- 3. Shipping price calculator (no registration needed) ---
  if (id === MENU_IDS.quote || id === QUOTE_IDS.again) return sendQuoteLink(customer, conv);
  if (id.startsWith("quote:go:")) return proceedWithQuote(customer, conv, id.slice("quote:go:".length), startRegistration);

  // --- 3b. Product sourcing (web form → PDF → fee → report) ---
  if (id === SOURCING_MENU_ID) return sendSourcingLink(customer, conv);
  if (id.startsWith("src:") && (await handleSourcingButton(customer, conv, id))) return;

  // --- 4. Menu navigation ---
  if (id.startsWith("grp:")) {
    const g = id.slice(4) as GroupKey;
    if (g in GROUPS) return void (await sendGroupMenu(msg.waId, g));
  }
  if (id.startsWith("svc:")) {
    const key = id.slice(4);
    const svcName = stripIcon(msg.text ?? "") || key;
    if (key === "shipping_lcl" || key === "shipping_fcl") return sendQuoteLink(customer, conv); // shipping → calculator first
    if (isSourcingService(key)) return sendSourcingLink(customer, conv); // factory search → sourcing form
    if (isTechService(key)) return sendTechLink(customer, conv, key); // web dev / automation → short form, no registration
    if (!customer.registration_complete) {
      conv.state = { ...conv.state, pending_service: { key, name: svcName } };
      await setState(conv.id, conv.state);
      return startRegistration(customer, conv, `لبدء طلب *${svcName}*، نحتاج إلى تسجيل بياناتك مرة واحدة فقط.`);
    }
    return requestService(customer, conv, key, svcName);
  }
  if (id === MENU_IDS.myOrders) return sendMyOrders(customer, conv);
  if (id.startsWith("order:")) return sendOrderDetail(customer, conv, id.slice("order:".length));
  if (id.startsWith("q:")) return sendQuoteDetail(customer, conv, id.slice(2));
  if (id.startsWith("pay:")) return startReceipt(customer, conv, id.slice(4));
  if (id.startsWith("payrc:")) return confirmCandidate(customer, conv, id.slice(6));

  // Image / PDF: maybe a bank transfer receipt
  if (msg.media && (msg.media.kind === "image" || msg.media.kind === "document")) {
    if (await handleReceiptMedia(customer, conv, msg.media)) return;
  }
  if (id === "act:bot") { // already back with the bot (human mode expired)
    await sendMainMenu(msg.waId, "كيف يمكننا مساعدتك؟ اختر من القائمة 👇");
    return logOutbound(conv.id, undefined, "interactive", "[القائمة الرئيسية]");
  }
  if (id === MENU_IDS.menu) {
    if (conv.state.handoff_pending) { const { handoff_pending: _p, ...rest } = conv.state; conv.state = rest; await setState(conv.id, rest); }
    await sendMainMenu(msg.waId, "كيف يمكننا مساعدتك؟ اختر من القائمة 👇");
    return logOutbound(conv.id, undefined, "interactive", "[القائمة الرئيسية]");
  }
  if (id === MENU_IDS.human) return requestHuman(customer, conv);
  if (id.startsWith("dept:")) {
    const d = (await listDepartments(true)).find((x) => x.key === id.slice(5));
    return handoffToHuman(customer, conv, `طلب التحدث مع ${d?.name_ar ?? "موظف"}`, d?.key);
  }

  // --- 5. Free text → AI agent ---
  const text = (msg.text ?? "").trim();
  const justGreeting = /^(ال)?سلام|^مرحب|^هلا|^اهلا|^أهلا|^hi\b|^hello\b|^hey\b/i.test(text) && text.length < 30;

  // Customer pressed "talk to staff" and is now describing the topic → AI routes it to the department
  if (text && (await routePendingHandoff(customer, conv, text))) return;

  // One-word shortcuts work without the AI
  const word = text.replace(/[\s.!؟?\u0640\u064B-\u0652]+/g, "").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[أإآ]/g, "ا");
  if (/^(طلباتي|طلبي|طلبات|طلبيتي|شحناتي|شحنتي)$/.test(word)) return sendMyOrders(customer, conv);
  if (/^(القائمه|قائمه|القائمهالرئيسيه|menu)$/i.test(word)) {
    await sendMainMenu(msg.waId, "كيف يمكننا مساعدتك؟ اختر من القائمة 👇");
    return logOutbound(conv.id, undefined, "interactive", "[القائمة الرئيسية]");
  }

  if (isNew) {
    // First contact: deterministic welcome + menu, then answer the question if there was one.
    await sendMainMenu(msg.waId, WELCOME_NEW);
    await logOutbound(conv.id, undefined, "interactive", "[رسالة ترحيب + القائمة]");
    if (agentEnabled() && text && !justGreeting) await runAgent(customer, conv, msg.waMessageId);
    return;
  }
  if (agentEnabled()) return runAgent(customer, conv, msg.waMessageId);

  await sendMainMenu(msg.waId, customer.registration_complete
    ? `أهلاً ${customer.full_name ?? ""} 👋\nرقم العميل: *${customer.code}*\nكيف يمكننا مساعدتك؟`
    : "أهلاً بك 👋 كيف يمكننا مساعدتك؟");
  await logOutbound(conv.id, undefined, "interactive", "[القائمة الرئيسية]");
}
