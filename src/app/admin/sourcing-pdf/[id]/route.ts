import { NextResponse, type NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth/staff";
import { buildSourcingPdf, getSourcing, sourcingPdfName } from "@/lib/sourcing/service";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Staff preview / download: ?mode=request (customer part) or report (all six sections, default). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return new NextResponse("unauthorized", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("bad id", { status: 400 });
  const r = await getSourcing(id);
  if (!r) return new NextResponse("not found", { status: 404 });
  const mode = req.nextUrl.searchParams.get("mode") === "request" ? "request" : "report";
  const pdf = await buildSourcingPdf(r, mode);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(sourcingPdfName(r, mode))}`,
      "Cache-Control": "private, no-store",
    },
  });
}
