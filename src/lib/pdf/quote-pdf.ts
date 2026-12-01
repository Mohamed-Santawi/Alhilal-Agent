import { db } from "../supabase";
import { wa } from "../whatsapp/send";
import type { QuoteBreakdown } from "../shipping/pricing";
import { getShippingSettings, transitFor, type StoredItem } from "../shipping/repo";
import { quoteHtml } from "./quote-html";
import { htmlToPdf } from "./render";

export const quotePdfName = (code: string) => `عرض-سعر-${code}.pdf`;

/** Renders the stored quote (air / LCL with a price) as a PDF. Returns null for requests without a price. */
export async function buildQuotePdf(quoteId: string): Promise<{ pdf: Buffer; code: string; total: number; customerId: string } | null> {
  const q = (await db().from("shipping_quotes").select("*, customers(code, full_name, wa_id)").eq("id", quoteId).single()).data;
  if (!q || q.total == null || !q.breakdown || (q.kind !== "air" && q.kind !== "lcl")) return null;
  const settings = await getShippingSettings();
  const c = q.customers as { code: string; full_name: string | null; wa_id: string };
  const html = quoteHtml({
    code: q.code, created_at: q.created_at, valid_until: q.valid_until,
    customer: { name: c.full_name, code: c.code, phone: `+${c.wa_id}` },
    items: (q.items as StoredItem[]).map((i) => ({ category_ar: i.category_ar, product: i.product, cartons: i.cartons })),
    b: q.breakdown as QuoteBreakdown,
    notes: { transit: transitFor(settings, q.kind), customs_notice: settings.customs_notice_ar },
    samples: settings.prices_are_samples,
  });
  return { pdf: await htmlToPdf(html), code: q.code, total: Number(q.total), customerId: q.customer_id };
}

/** Renders and uploads the quote PDF to WhatsApp. Returns null on any failure so the caller can fall back to text. */
export async function uploadQuotePdf(quoteId: string): Promise<{ mediaId: string; filename: string } | null> {
  try {
    const built = await buildQuotePdf(quoteId);
    if (!built) return null;
    const filename = quotePdfName(built.code);
    return { mediaId: await wa.uploadMedia(built.pdf, "application/pdf", filename), filename };
  } catch (err) {
    console.error("[quote-pdf] failed, falling back to text", err);
    return null;
  }
}
