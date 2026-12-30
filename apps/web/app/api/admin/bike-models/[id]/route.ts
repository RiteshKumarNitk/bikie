import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { updateBikeModelSchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

/**
 * ADR-120 — correct a model (make, name, category, specs) or switch it off (`isActive: false`).
 * Switched-off models disappear from providers' pickers; bikes already listed with them keep
 * working. Nothing is deleted.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const limited = await enforceRateLimit("admin-bike-model-write", session.user.id, { requests: 60, windowSeconds: 60 });
  if (limited) return limited;

  const { id } = await params;
  const parsed = updateBikeModelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const result = await getRentalsBookingsModule().fleet.updateBikeModel(id, parsed.data);
  if (!result.ok) {
    return result.reason === "DUPLICATE"
      ? NextResponse.json({ error: "DUPLICATE", message: "That make and model is already in the list." }, { status: 409 })
      : NextResponse.json({ error: "NOT_FOUND", message: "Model not found." }, { status: 404 });
  }
  await logAdminAction({
    userId: session.user.id,
    action: "UPDATE_BIKE_MODEL",
    entity: "BikeModel",
    entityId: id,
    metadata: { changes: parsed.data },
  });
  return NextResponse.json({ model: result.model });
}
