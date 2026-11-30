import { env } from "../env";

/** Downloads a customer's WhatsApp media (image / PDF) by its media id. */
export async function fetchMedia(id: string): Promise<{ buffer: Buffer; mime: string }> {
  const e = env();
  const auth = { Authorization: `Bearer ${e.WHATSAPP_TOKEN}` };
  const meta = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${id}`, { headers: auth });
  if (!meta.ok) throw new Error(`media meta ${meta.status}`);
  const { url, mime_type } = (await meta.json()) as { url: string; mime_type?: string };
  const file = await fetch(url, { headers: auth });
  if (!file.ok) throw new Error(`media download ${file.status}`);
  return { buffer: Buffer.from(await file.arrayBuffer()), mime: mime_type ?? "application/octet-stream" };
}
