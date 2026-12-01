import { NextResponse, type NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth/staff";
import { buildQuotePdf, quotePdfName } from "@/lib/pdf/quote-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Staff download of a priced quote as PDF (same file the customer receives on WhatsApp). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("bad id", { status: 400 });
  const built = await buildQuotePdf(id);
  if (!built) return new NextResponse("no priced quote", { status: 404 });
  return new NextResponse(new Uint8Array(built.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(quotePdfName(built.code))}`,
      "Cache-Control": "private, no-store",
    },
  });
}
