import { SetMetadata } from '@nestjs/common';

/**
 * Canonical role names follow the PRD (4.1 User Roles + platform-internal roles).
 * Legacy tokens are normalized at the guard layer so existing JWTs and
 * @Roles(...) annotations keep working.
 */
export const CANONICAL_ROLES = [
  'SUPER_ADMIN',
  'BILLING_ADMIN',
  'SALES_OPS',
  'SYSTEM',
  'ORG_OWNER',
  'BRANCH_MANAGER',
  'ADMIN',
  'ACADEMIC_COORDINATOR',
  'TUTOR',
  'FINANCE',
  'STUDENT',
  'PARENT',
] as const;

export type Role = (typeof CANONICAL_ROLES)[number] | 'TENANT_ADMIN' | 'ORG_ADMIN' | 'BRANCH_ADMIN';

export const ROLE_ALIASES: Record<string, Role> = {
  TENANT_ADMIN: 'ORG_OWNER',
  ORG_ADMIN: 'ORG_OWNER',
  BRANCH_ADMIN: 'BRANCH_MANAGER',
};

const CANONICAL_SET = new Set<string>(CANONICAL_ROLES);

export function normalizeRole(role: unknown): Role | undefined {
  if (typeof role !== 'string') return undefined;
  const mapped = ROLE_ALIASES[role.toUpperCase()] ?? role.toUpperCase();
  return CANONICAL_SET.has(mapped) ? (mapped as Role) : undefined;
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles.map((r) => normalizeRole(r) ?? r));
