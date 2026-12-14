import { NextResponse } from "next/server";
import { AdminService } from "@bikie/services";
import { updateCategorySchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const limited = await enforceRateLimit("admin-category-write", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const { id } = await params;
  const parsed = updateCategorySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const category = await AdminService.updateCategory(id, parsed.data);
    await logAdminAction({
      userId: session.user.id,
      action: "UPDATE_CATEGORY",
      entity: "Category",
      entityId: id,
      metadata: { changes: parsed.data },
    });
    return NextResponse.json({ category });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "P2025") return NextResponse.json({ error: "Category not found." }, { status: 404 });
    if (code === "P2002") {
      return NextResponse.json({ error: "A category with this type or slug already exists." }, { status: 409 });
    }
    throw err;
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const limited = await enforceRateLimit("admin-category-write", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const { id } = await params;
  const result = await AdminService.deleteCategory(id);
  if (result === "NOT_FOUND") return NextResponse.json({ error: "Category not found." }, { status: 404 });
  if (result === "IN_USE") {
    return NextResponse.json(
      { error: "Bikes still use this category. Move those bikes to another category first." },
      { status: 409 },
    );
  }

  await logAdminAction({
    userId: session.user.id,
    action: "DELETE_CATEGORY",
    entity: "Category",
    entityId: id,
  });
  return NextResponse.json({ success: true });
}
