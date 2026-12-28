import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { bikeBlockSchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";
import { bikeNotFound } from "@/lib/fleet-responses";

type Params = { params: Promise<{ id: string }> };

/** ADR-116 — dates the owner blocked on one of their own bikes (service, personal use). */
export async function GET(_request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.listBlocks(session.user.id, id);
  if (!result.ok) return bikeNotFound();
  return NextResponse.json({ blocks: result.blocks });
}

const BLOCK_ERRORS = {
  INVALID_DATES: { status: 400, message: "Pick a valid start and end date." },
  IN_THE_PAST: { status: 400, message: "You can't block dates that have already passed." },
  TOO_LONG: { status: 400, message: "You can block at most 365 days at a time." },
  OVERLAPS_BOOKING: {
    status: 409,
    message: "A booking already covers some of these dates. Handle that booking first.",
  },
} as const;

/** Blocks whole days (India time, both inclusive). Riders can't book those days, and a range
 * that overlaps an existing booking is refused. */
export async function POST(request: Request, { params }: Params) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const parsed = bikeBlockSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await params;
  const result = await getRentalsBookingsModule().fleet.addBlock(session.user.id, id, parsed.data);
  if (result.ok) return NextResponse.json({ block: result.block }, { status: 201 });
  if (result.reason === "NOT_FOUND") return bikeNotFound();
  const { status, message } = BLOCK_ERRORS[result.reason];
  return NextResponse.json({ error: result.reason, message }, { status });
}
