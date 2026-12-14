import { NextResponse } from "next/server";
import { AdminService } from "@bikie/services";
import { createCategorySchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";
import { enforceRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Admin bike-category list, with how many bikes use each one. */
export async function GET() {
  const { error } = await requireRole("ADMIN");
  if (error) return error;

  const categories = await AdminService.getAllCategoriesAdmin();
  return NextResponse.json({ categories });
}

export async function POST(request: Request) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const limited = await enforceRateLimit("admin-category-write", session.user.id, { requests: 30, windowSeconds: 60 });
  if (limited) return limited;

  const parsed = createCategorySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const category = await AdminService.createCategory(parsed.data);
    await logAdminAction({
      userId: session.user.id,
      action: "CREATE_CATEGORY",
      entity: "Category",
      entityId: category.id,
      metadata: { name: category.name, type: category.type },
    });
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "A category with this type or slug already exists." },
        { status: 409 },
      );
    }
    throw err;
  }
}
