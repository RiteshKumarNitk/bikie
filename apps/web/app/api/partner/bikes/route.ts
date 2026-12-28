import { NextResponse } from "next/server";
import { BikeService, getRentalsBookingsModule } from "@bikie/services";
import { createPartnerBikeSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";
import { listingFailureResponse } from "@/lib/fleet-responses";

export async function GET() {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const bikes = await BikeService.getByOwner(session.user.id);
  return NextResponse.json({ bikes });
}

/**
 * A Service Provider listing their own bike. `requirePartnerCapability` confirms general Service
 * Provider capability; the fleet application then requires a RENTAL-type provider for NEW
 * listings (see partner-features.ts) — same split as the mechanic-listings routes. The slug is
 * generated server-side and `ownerId` is always the caller, never taken from the body.
 *
 * ADR-116: `listingStatus: "DRAFT"` saves an unfinished listing; `"LIVE"` must pass the publish
 * check (422 `LISTING_INCOMPLETE` with the `missing` fields). Without it (older apps, the web
 * Fleet page) the bike goes LIVE exactly as before.
 */
export async function POST(request: Request) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const parsed = createPartnerBikeSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const result = await getRentalsBookingsModule().fleet.createBike(session.user.id, parsed.data);
  if (!result.ok) return listingFailureResponse(result);
  return NextResponse.json({ bike: result.bike }, { status: 201 });
}
