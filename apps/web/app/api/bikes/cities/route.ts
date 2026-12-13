import { NextResponse } from "next/server";
import { BikeService } from "@bikie/services";

// DB-backed — must render at request time, not prerendered at build (see
// apps/web/app/api/categories/route.ts for why).
export const dynamic = "force-dynamic";

/** Public: the cities that have bikes listed, with counts — feeds the app's city picker. */
export async function GET() {
  const cities = await BikeService.getCities();
  return NextResponse.json({ cities });
}
