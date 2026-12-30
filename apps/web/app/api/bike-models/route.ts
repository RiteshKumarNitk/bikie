import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";

// DB-backed: render at request time (see /api/categories).
export const dynamic = "force-dynamic";

/**
 * ADR-120 — the shared list of two-wheeler makes and models (active ones only) that every Service
 * Provider picks from when listing a bike. Public: it is the same list for everyone and holds no
 * user data. Each model carries its category and usual specs; there are no photos.
 */
export async function GET() {
  const models = await getRentalsBookingsModule().fleet.listBikeModels(false);
  return NextResponse.json({ models });
}
