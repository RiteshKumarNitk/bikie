import { NextResponse } from "next/server";
import { AdminService, getRentalsBookingsModule } from "@bikie/services";
import { updateBookingStatusSchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";

/** ADR-119 — one booking in full for support and disputes: both parties, timeline, bill, deposit,
 * the licence the shop recorded and the handover/return odometer and fuel. View only; every read
 * is audit-logged. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  const booking = await getRentalsBookingsModule().fleet.adminBookingDetail(id);
  if (!booking) return NextResponse.json({ error: "NOT_FOUND", message: "Booking not found." }, { status: 404 });
  await logAdminAction({
    userId: session.user.id,
    action: "VIEW_BOOKING_DETAIL",
    entity: "Booking",
    entityId: id,
  });
  return NextResponse.json({ booking });
}

export async function PATCH(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  const parsed = updateBookingStatusSchema.safeParse(await _request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  await AdminService.updateBookingStatus(id, parsed.data.status);
  await logAdminAction({
    userId: session.user.id,
    action: "UPDATE_BOOKING_STATUS",
    entity: "Booking",
    entityId: id,
    metadata: { newStatus: parsed.data.status },
  });
  return NextResponse.json({ success: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  await AdminService.deleteBooking(id);
  await logAdminAction({
    userId: session.user.id,
    action: "DELETE_BOOKING",
    entity: "Booking",
    entityId: id,
  });
  return NextResponse.json({ success: true });
}