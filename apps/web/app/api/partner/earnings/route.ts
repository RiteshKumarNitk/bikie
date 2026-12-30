import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { partnerEarningsQuerySchema } from "@bikie/validation";
import { requirePartnerCapability } from "@/lib/require-role";

/** ADR-119 — one month (India time, default this month) of the caller's completed rentals:
 * rental and charges totals, what is still unpaid, and per bike. Deposits are not earnings. */
export async function GET(request: Request) {
  const { session, error } = await requirePartnerCapability();
  if (error) return error;

  const query = partnerEarningsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return NextResponse.json({ error: query.error.flatten() }, { status: 400 });

  const result = await getRentalsBookingsModule().fleet.earnings(session.user.id, query.data.month ?? null);
  if (!result.ok) return NextResponse.json({ error: "INVALID_MONTH", message: "Use a month like 2027-01." }, { status: 400 });
  return NextResponse.json({ earnings: result.earnings });
}
