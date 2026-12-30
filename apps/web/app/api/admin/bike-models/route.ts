import { NextResponse } from "next/server";
import { getRentalsBookingsModule } from "@bikie/services";
import { createBikeModelSchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** ADR-120 — the whole shared model list, including models switched off. */
export async function GET() {
  const { error } = await requireRole("ADMIN");
  if (error) return error;

  const models = await getRentalsBookingsModule().fleet.listBikeModels(true);
  return NextResponse.json({ models });
}

/** ADR-120 — add a make + model to the shared list. 409 when it already exists. */
export async function POST(request: Request) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const limited = await enforceRateLimit("admin-bike-model-write", session.user.id, { requests: 60, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = createBikeModelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const result = await getRentalsBookingsModule().fleet.addBikeModel(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: "DUPLICATE", message: "That make and model is already in the list." }, { status: 409 });
  }
  await logAdminAction({
    userId: session.user.id,
    action: "CREATE_BIKE_MODEL",
    entity: "BikeModel",
    entityId: result.model.id,
    metadata: { brand: result.model.brand, name: result.model.name, category: result.model.category },
  });
  return NextResponse.json({ model: result.model }, { status: 201 });
}
