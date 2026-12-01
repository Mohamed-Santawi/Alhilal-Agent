import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require_ = createRequire(import.meta.url);

/** Tajawal (Arabic + Latin) embedded as base64, so the PDF looks the same on every server. */
let fontCss: string | null = null;
export function embeddedFontCss() {
  if (fontCss) return fontCss;
  const dir = path.dirname(require_.resolve("@fontsource/tajawal/package.json"));
  const face = (subset: string, weight: number, range: string) => {
    const b64 = readFileSync(path.join(dir, "files", `tajawal-${subset}-${weight}-normal.woff2`)).toString("base64");
    return `@font-face{font-family:Tajawal;font-weight:${weight};src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${range};}`;
  };
  const AR = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";
  const LA = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  fontCss = [face("arabic", 400, AR), face("arabic", 700, AR), face("latin", 400, LA), face("latin", 700, LA)].join("\n");
  return fontCss;
}

/**
 * HTML → PDF with headless Chromium (Arabic shaping and right-to-left text render correctly).
 * On Vercel it uses @sparticuz/chromium; locally set CHROME_PATH to your Chrome/Chromium executable.
 */
export async function htmlToPdf(html: string, opts: { footerHtml?: string; marginTop?: string; marginBottom?: string } = {}): Promise<Buffer> {
  const puppeteer = await import("puppeteer-core");
  let executablePath = process.env.CHROME_PATH;
  let args: string[] = ["--no-sandbox", "--disable-setuid-sandbox"];
  if (!executablePath) {
    const chromium = (await import("@sparticuz/chromium")).default;
    executablePath = await chromium.executablePath();
    args = chromium.args;
  }
  const browser = await puppeteer.launch({ executablePath, args, headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: "A4", printBackground: true,
      margin: { top: opts.marginTop ?? "0", right: "0", bottom: opts.marginBottom ?? "0", left: "0" },
      ...(opts.footerHtml ? { displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: opts.footerHtml } : {}),
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
