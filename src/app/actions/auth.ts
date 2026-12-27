"use server";

import { redirect } from "next/navigation";
import { authenticate, clearSessionCookie, setSessionCookie } from "@/lib/auth";
import { ROLES } from "@/lib/roles";

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") || "");
  const password = String(formData.get("password") || "");
  const user = await authenticate(email, password);
  if (!user) redirect("/login?error=invalid");

  await setSessionCookie({
    userId: user.userId,
    tenantId: user.tenantId,
    name: user.name,
    email: user.email,
    roles: user.roles,
    permissions: user.permissions,
    branchIds: user.branchIds,
    studentId: user.studentId,
    guardianId: user.guardianId,
    tutorId: user.tutorId,
  });
  const staffRoles = [
    ROLES.PLATFORM_SUPER_ADMIN,
    ROLES.ORGANIZATION_OWNER,
    ROLES.BRANCH_MANAGER,
    ROLES.ADMIN,
    ROLES.ACADEMIC_COORDINATOR,
    ROLES.TUTOR,
    ROLES.FINANCE,
  ] as string[];
  const isPureParent = Boolean(user.guardianId) && !user.roles.some((r) => staffRoles.includes(r));
  redirect(isPureParent ? "/portal" : "/dashboard");
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}
