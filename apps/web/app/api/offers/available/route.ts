import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { requireSession } from "@/lib/require-role";

export const dynamic = "force-dynamic";

/** ADR-103 — the one free trial / launch offer the signed-in user can claim now (or null). */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;

  const offer = await OfferService.getAvailableOffer(session.user.id);
  return NextResponse.json({ offer });
}
