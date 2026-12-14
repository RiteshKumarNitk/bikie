import { NextResponse } from "next/server";
import { AdminService, isReservedFreePlanId } from "@bikie/services";
import { updateMembershipPlanSchema } from "@bikie/validation";
import { requireRole } from "@/lib/require-role";
import { logAdminAction } from "@/lib/audit";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  if (isReservedFreePlanId(id)) {
    return NextResponse.json(
      { error: "This is the built-in free membership plan used by offers. It can't be changed or deleted." },
      { status: 409 },
    );
  }
  const parsed = updateMembershipPlanSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const plan = await AdminService.updateMembershipPlan(id, parsed.data);
  await logAdminAction({
    userId: session.user.id,
    action: "UPDATE_MEMBERSHIP_PLAN",
    entity: "MembershipPlan",
    entityId: id,
  });
  return NextResponse.json({ plan });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireRole("ADMIN");
  if (error) return error;

  const { id } = await params;
  if (isReservedFreePlanId(id)) {
    return NextResponse.json(
      { error: "This is the built-in free membership plan used by offers. It can't be changed or deleted." },
      { status: 409 },
    );
  }
  const result = await AdminService.deleteMembershipPlan(id);
  if (!result.ok) {
    return NextResponse.json(
      {
        error:
          "This plan has active or past subscribers and can't be deleted. Deactivate it instead so it stops being offered to new members.",
      },
      { status: 409 },
    );
  }
  await logAdminAction({
    userId: session.user.id,
    action: "DELETE_MEMBERSHIP_PLAN",
    entity: "MembershipPlan",
    entityId: id,
  });
  return NextResponse.json({ success: true });
}
