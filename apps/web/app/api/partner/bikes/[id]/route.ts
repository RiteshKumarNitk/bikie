import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { updatePartnerBikeSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";
import { bikeNotFound as NOT_FOUND, listingFailureResponse } from "@/lib/fleet-responses";

type Params = { params: Promise<{ id: string }> };

/** One of the caller's own bikes, with every editable field (prefills the edit form). */
export async function GET(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.getOwnBike(session.user.id, id);
  if (!result.ok) return NOT_FOUND();
  return NextResponse.json({ bike: result.bike });
}

/** Edit one of the caller's own bikes. Ownership is enforced inside the UPDATE itself, so another
 * provider's bike id behaves exactly like a missing one (404, never 403 — no existence leak).
 *
 * ADR-116: `listingStatus` publishes a draft (publish check, 422 when incomplete), pauses or
 * resumes. A bike BIKIE hid answers 409 `HIDDEN_BY_ADMIN`. */
export async function PATCH(request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const parsed = updatePartnerBikeSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.updateOwnBike(session.user.id, id, parsed.data);
  if (!result.ok) return listingFailureResponse(result);
  return NextResponse.json({ bike: result.bike });
}

/** Remove one of the caller's own bikes. A bike with any booking history can't be deleted
 * (bookings and reviews reference it) — 409 with a readable message instead of the previous
 * foreign-key 500. */
export async function DELETE(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.deleteOwnBike(session.user.id, id);
  if (result.ok) return NextResponse.json({ success: true });
  if (result.reason === "HAS_BOOKINGS") {
    return NextResponse.json(
      {
        error: "HAS_BOOKINGS",
        message: "This bike has bookings, so it can't be deleted. Pause it instead to stop new bookings.",
      },
      { status: 409 },
    );
  }
  return NOT_FOUND();
}
