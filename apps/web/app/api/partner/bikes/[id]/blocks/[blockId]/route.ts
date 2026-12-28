import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { requirePartnerCapability } from "@/lib/require-role";

type Params = { params: Promise<{ id: string; blockId: string }> };

/** ADR-116 — removes one blocked range from one of the caller's own bikes. */
export async function DELETE(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id, blockId } = await params;
  const result = await getRentalsBookingsModule().fleet.removeBlock(session.user.id, id, blockId);
  if (!result.ok) {
    return NextResponse.json({ error: "NOT_FOUND", message: "Blocked dates not found." }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
