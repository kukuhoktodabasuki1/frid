import "server-only";

import { redirect } from "next/navigation";
import {
  canAccessScope,
  contextScope,
  getAccessContext,
  hasPermission,
  type AccessContext,
  type Scope,
} from "./access";
import type { PermissionKey } from "./permissions";

function forbidden(): never {
  redirect("/login?error=forbidden");
}

export async function requireAccessContext(): Promise<AccessContext> {
  const { requireSession } = await import("./auth");
  const session = await requireSession();
  const context = await getAccessContext(session.userId, session.tenantId);
  if (!context) forbidden();
  return context;
}

export async function requirePermission(
  permission: PermissionKey,
  scope?: Scope,
): Promise<AccessContext> {
  const context = await requireAccessContext();
  const effectiveScope = scope ?? contextScope(context);
  if (!hasPermission(context, permission) || !canAccessScope(context, effectiveScope)) forbidden();
  return context;
}
