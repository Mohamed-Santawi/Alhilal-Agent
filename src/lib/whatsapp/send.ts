import { env } from "../env";

type ListRow = { id: string; title: string; description?: string };   // title ≤ 24 chars, desc ≤ 72
type ListSection = { title: string; rows: ListRow[] };                // max 10 rows TOTAL across sections
type Button = { id: string; title: string };                          // max 3 buttons, title ≤ 20 chars

/** Carries Meta's numeric error code (e.g. 131030 not in allowed list, 139000 blocked by integrity). */
export class WaApiError extends Error {
  constructor(public status: number, public code: number | undefined, public body: unknown) {
    super(`WhatsApp API ${status}: ${JSON.stringify(body)}`);
  }
}

/**
 * Users who adopted a WhatsApp username may arrive with only a business-scoped user ID
 * (BSUID, e.g. "SA.1349120865530274"). Those must be addressed via `recipient`, not `to`.
 */
export const isBsuid = (id: string) => /^[A-Z]{2}\./.test(id);
function toRecipient(payload: Record<string, unknown>) {
  const to = payload.to;
  if (typeof to !== "string" || !isBsuid(to)) return payload;
  const { to: _omit, ...rest } = payload;
  void _omit;
  return { recipient_type: "individual", ...rest, recipient: to };
}

async function callApi(payload: Record<string, unknown>) {
  const e = env();
  const res = await fetch(
    `https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...toRecipient(payload) }),
    },
  );
  const json = await res.json();
  if (!res.ok) throw new WaApiError(res.status, json?.error?.code, json);
  return json as { messages: Array<{ id: string }> };
}

/** Uploads a file (e.g. a PDF quote) to WhatsApp and returns its media id. */
async function uploadMedia(data: Buffer, mime: string, filename: string): Promise<string> {
  const e = env();
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", mime);
  form.set("file", new Blob([new Uint8Array(data)], { type: mime }), filename);
  const res = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/media`, {
    method: "POST", headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}` }, body: form,
  });
  const json = await res.json();
  if (!res.ok) throw new WaApiError(res.status, json?.error?.code, json);
  return json.id as string;
}

export const wa = {
  uploadMedia,

  /** A document (PDF) by media id, shown with its file name and an optional caption. */
  document: (to: string, mediaId: string, filename: string, caption?: string) =>
    callApi({ to, type: "document", document: { id: mediaId, filename, ...(caption ? { caption } : {}) } }),

  text: (to: string, body: string) =>
    callApi({ to, type: "text", text: { body, preview_url: true } }),

  /** Reply buttons. `doc` attaches a PDF as the message header, so the file and its buttons arrive as one message. */
  buttons: (to: string, body: string, buttons: Button[], doc?: { mediaId: string; filename: string }) => {
    if (buttons.length > 3) throw new Error("WhatsApp allows max 3 reply buttons");
    return callApi({
      to,
      type: "interactive",
      interactive: {
        type: "button",
        ...(doc ? { header: { type: "document", document: { id: doc.mediaId, filename: doc.filename } } } : {}),
        body: { text: body },
        action: { buttons: buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
      },
    });
  },

  /** A message with one button that opens a URL (calculator, registration form). */
  ctaUrl: (to: string, body: string, buttonText: string, url: string, footer?: string) =>
    callApi({
      to,
      type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: body },
        ...(footer ? { footer: { text: footer.slice(0, 60) } } : {}),
        action: { name: "cta_url", parameters: { display_text: buttonText.slice(0, 20), url } },
      },
    }),

  list: (to: string, body: string, buttonLabel: string, sections: ListSection[]) => {
    const rows = sections.reduce((n, s) => n + s.rows.length, 0);
    if (rows > 10) throw new Error(`WhatsApp list allows max 10 rows, got ${rows}`);
    return callApi({
      to,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: body },
        action: {
          button: buttonLabel.slice(0, 20),
          sections: sections.map((s) => ({
            title: s.title.slice(0, 24),
            rows: s.rows.map((r) => ({ id: r.id, title: r.title.slice(0, 24), description: r.description?.slice(0, 72) })),
          })),
        },
      },
    });
  },

  /** Opens a WhatsApp Flow (form inside WhatsApp). The submission comes back as interactive.nfm_reply. */
  flow: (to: string, opts: {
    body: string; cta: string; flowId: string; flowToken: string; screen: string;
    header?: string; footer?: string; data?: Record<string, unknown>; mode?: "draft" | "published";
  }) =>
    callApi({
      to,
      type: "interactive",
      interactive: {
        type: "flow",
        ...(opts.header ? { header: { type: "text", text: opts.header } } : {}),
        body: { text: opts.body },
        ...(opts.footer ? { footer: { text: opts.footer } } : {}),
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_token: opts.flowToken,
            flow_id: opts.flowId,
            flow_cta: opts.cta.slice(0, 20),
            flow_action: "navigate",
            flow_action_payload: { screen: opts.screen, ...(opts.data ? { data: opts.data } : {}) },
            ...(opts.mode === "draft" ? { mode: "draft" } : {}),
          },
        },
      },
    }),

  /** Template message — required to message a customer outside the 24h window. */
  /** Image by public/signed URL, with an optional caption. */
  image: (to: string, link: string, caption?: string) =>
    callApi({ to, type: "image", image: { link, ...(caption ? { caption } : {}) } }),

  /** Approved template; `buttonPayloads[i]` is returned to us when the customer taps quick-reply button i. */
  template: (to: string, name: string, lang = "ar", bodyParams: string[] = [], buttonPayloads: string[] = []) =>
    callApi({
      to,
      type: "template",
      template: {
        name,
        language: { code: lang },
        components: [
          ...(bodyParams.length ? [{ type: "body", parameters: bodyParams.map((t) => ({ type: "text", text: t })) }] : []),
          ...buttonPayloads.map((payload, i) => ({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload }] })),
        ],
      },
    }),

  markRead: (messageId: string) => callApi({ status: "read", message_id: messageId }),

  /** Marks as read AND shows "typing…" to the customer (up to ~25s or until we reply). */
  typing: (messageId: string) => callApi({ status: "read", message_id: messageId, typing_indicator: { type: "text" } }),
};
