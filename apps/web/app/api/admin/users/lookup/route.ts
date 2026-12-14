import { NextResponse } from "next/server";
import { OfferService } from "@bikie/services";
import { requireRole } from "@/lib/require-role";

export const dynamic = "force-dynamic";

/** ADR-103 — find a user (phone, email or name prefix) to grant a free membership to. */
export async function GET(request: Request) {
  const { error } = await requireRole("ADMIN");
  if (error) return error;
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 100);
  const users = await OfferService.searchUsers(q);
  return NextResponse.json({ users });
}
