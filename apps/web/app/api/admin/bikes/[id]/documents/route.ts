import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";

/** ADR-116 — an admin reading a bike's private papers (complaints, disputes). Each read is
 * audit-logged; the links expire after a few minutes. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  const documents = await getRentalsBookingsModule().fleet.adminListDocuments(id);
  await logAdminAction({
    userId: session.user.id,
    action: "VIEW_BIKE_DOCUMENTS",
    entity: "Bike",
    entityId: id,
  });
  return NextResponse.json({ documents });
}
