// Minimal typing of the WhatsApp Cloud API webhook payload (only what we use).

export type WaMedia = { id: string; mime_type?: string; caption?: string; filename?: string };

export type WaInboundMessage = {
  id: string;
  from?: string; // phone (international, no +) — omitted for some username users
  from_user_id?: string; // business-scoped user ID (BSUID), always present on new webhook versions
  timestamp: string;
  type: "text" | "interactive" | "image" | "document" | "video" | "audio" | "button" | "location" | string;
  text?: { body: string };
  interactive?: {
    type: "list_reply" | "button_reply" | "nfm_reply";
    list_reply?: { id: string; title: string };
    button_reply?: { id: string; title: string };
    nfm_reply?: { response_json: string; name?: string }; // WhatsApp Flows submission
  };
  button?: { payload: string; text: string }; // template quick-reply
  image?: WaMedia;
  document?: WaMedia;
  video?: WaMedia;
  audio?: WaMedia;
};

export type WaWebhookBody = {
  object: string;
  entry?: Array<{
    changes?: Array<{
      field: string;
      value: {
        messaging_product: "whatsapp";
        metadata: { phone_number_id: string };
        contacts?: Array<{ wa_id?: string; user_id?: string; profile?: { name?: string } }>;
        messages?: WaInboundMessage[];
        statuses?: Array<{ id: string; status: string; recipient_id: string }>;
      };
    }>;
  }>;
};

/** Normalized inbound message the rest of the app works with. */
export type Inbound = {
  waMessageId: string;
  waId: string;
  profileName?: string;
  type: WaInboundMessage["type"];
  text?: string;       // text body, or the title of the chosen list/button
  replyId?: string;    // id of the chosen list row / button
  flowResponse?: Record<string, unknown>;
  media?: WaMedia & { kind: "image" | "document" | "video" | "audio" };
  raw: WaInboundMessage;
};

export function extractInbound(body: WaWebhookBody): Inbound[] {
  const out: Inbound[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v?.messages) continue; // status updates (sent/delivered/read) are ignored for now
      const contacts = v.contacts ?? [];
      for (const m of v.messages) {
        // Prefer the phone number; fall back to the BSUID when WhatsApp hides the number.
        const c = contacts.find((x) => (m.from && x.wa_id === m.from) || (m.from_user_id && x.user_id === m.from_user_id)) ?? (contacts.length === 1 ? contacts[0] : undefined);
        const waId = m.from ?? c?.wa_id ?? m.from_user_id ?? c?.user_id;
        if (!waId) { console.warn("[whatsapp] inbound without sender id", m.id); continue; }
        const i = m.interactive;
        const reply = i?.list_reply ?? i?.button_reply;
        const mediaKind = (["image", "document", "video", "audio"] as const).find((k) => m[k]);
        let flowResponse: Record<string, unknown> | undefined;
        if (i?.nfm_reply?.response_json) {
          try { flowResponse = JSON.parse(i.nfm_reply.response_json); } catch { /* ignore */ }
        }
        out.push({
          waMessageId: m.id,
          waId,
          profileName: c?.profile?.name,
          type: m.type,
          text: m.text?.body ?? reply?.title ?? m.button?.text ?? m[mediaKind ?? "image"]?.caption,
          replyId: reply?.id ?? m.button?.payload,
          flowResponse,
          media: mediaKind ? { ...m[mediaKind]!, kind: mediaKind } : undefined,
          raw: m,
        });
      }
    }
  }
  return out;
}
