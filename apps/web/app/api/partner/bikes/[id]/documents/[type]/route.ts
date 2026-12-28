import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { BIKE_DOCUMENT_TYPES } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

type Params = { params: Promise<{ id: string; type: string }> };

const NOT_FOUND = () => NextResponse.json({ error: "NOT_FOUND", message: "Paper not found." }, { status: 404 });

/** ADR-116 — removes one paper (and its private file) from one of the caller's own bikes. */
export async function DELETE(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id, type } = await params;
  const docType = BIKE_DOCUMENT_TYPES.find((t) => t === type.toUpperCase());
  if (!docType) return NOT_FOUND();
  const result = await getRentalsBookingsModule().fleet.deleteDocument(session.user.id, id, docType);
  if (!result.ok) return NOT_FOUND();
  return NextResponse.json({ success: true });
}
