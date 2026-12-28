import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { adminBikeVisibilitySchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";

/**
 * ADR-116 — BIKIE's only moderation step for listings: hide a bike (fake, unsafe, wrong papers)
 * with a reason the owner sees, or show it again. There is no approval step; bikes go live when
 * their owner publishes them. The owner can't change the status of a hidden bike.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const parsed = adminBikeVisibilitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await params;
  const fleet = getRentalsBookingsModule().fleet;
  if (parsed.data.hidden) {
    const result = await fleet.adminHideBike(session.user.id, id, parsed.data.reason);
    if (!result.ok) return NextResponse.json({ error: "NOT_FOUND", message: "Bike not found." }, { status: 404 });
    await logAdminAction({
      userId: session.user.id,
      action: "HIDE_BIKE",
      entity: "Bike",
      entityId: id,
      metadata: { reason: parsed.data.reason },
    });
    return NextResponse.json({ success: true, listingStatus: "HIDDEN" });
  }

  const result = await fleet.adminUnhideBike(id);
  if (!result.ok) {
    return NextResponse.json({ error: "NOT_HIDDEN", message: "This bike isn't hidden." }, { status: 409 });
  }
  await logAdminAction({ userId: session.user.id, action: "UNHIDE_BIKE", entity: "Bike", entityId: id });
  return NextResponse.json({ success: true, listingStatus: "LIVE" });
}
