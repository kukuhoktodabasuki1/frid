import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { ROLES, type RoleKey } from "./roles";
import type { PermissionKey } from "./permissions";

export type Scope =
  | { type: "platform" }
  | { type: "tenant" }
  | { type: "branch"; branchId: string }
  | { type: "branches"; branchIds: string[] }
  | { type: "student"; studentId: string }
  | { type: "tutor"; tutorId: string }
  | { type: "related" }
  | { type: "own"; userId: string };

export type AccessContext = {
  userId: string;
  tenantId: string;
  roles: RoleKey[];
  permissions: PermissionKey[];
  branchIds: string[];
  studentId: string | null;
  guardianId: string | null;
  tutorId: string | null;
};

const TENANT_WIDE_ROLES = new Set<RoleKey>([
  ROLES.PLATFORM_SUPER_ADMIN,
  ROLES.ORGANIZATION_OWNER,
  ROLES.FINANCE,
]);

const BRANCH_WIDE_ROLES = new Set<RoleKey>([
  ROLES.ORGANIZATION_OWNER,
  ROLES.BRANCH_MANAGER,
  ROLES.ADMIN,
  ROLES.ACADEMIC_COORDINATOR,
  ROLES.FINANCE,
  ROLES.PLATFORM_SUPER_ADMIN,
]);

const PLATFORM_ROLES = new Set<RoleKey>([ROLES.PLATFORM_SUPER_ADMIN]);

export const PLATFORM_MANAGEMENT_ROLES = Array.from(PLATFORM_ROLES);

function normalizeRole(value: string): RoleKey | null {
  const match = (Object.values(ROLES) as string[]).find((role) => role === value);
  return match ? (match as RoleKey) : null;
}

export async function getAccessContext(userId: string, tenantId: string): Promise<AccessContext | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    include: {
      userRoles: { include: { role: true } },
      branchAssignments: true,
      studentProfile: true,
      guardianProfile: true,
      tutor: true,
    },
  });

  if (!user || user.status !== "active") return null;

  const roles = user.userRoles
    .map((assignment) => normalizeRole(assignment.role.name))
    .filter((role): role is RoleKey => role !== null);

  const roleIds = user.userRoles.map((assignment) => assignment.roleId);
  const rolePermissions = roleIds.length
    ? await prisma.rolePermission.findMany({
        where: { roleId: { in: roleIds } },
        include: { permission: true },
      })
    : [];

  const permissions = Array.from(
    new Set(rolePermissions.map((rp) => rp.permission.key as PermissionKey)),
  );

  return {
    userId: user.id,
    tenantId: user.tenantId,
    roles,
    permissions,
    branchIds: user.branchAssignments.map((assignment) => assignment.branchId),
    studentId: user.studentProfile?.studentId ?? null,
    guardianId: user.guardianProfile?.guardianId ?? null,
    tutorId: user.tutor?.id ?? null,
  };
}

export function hasPermission(context: AccessContext, permission: PermissionKey) {
  return context.permissions.includes(permission);
}

export function hasRole(context: AccessContext, roles: RoleKey[]) {
  return roles.some((role) => context.roles.includes(role));
}

export function isTenantWide(context: AccessContext) {
  return context.roles.some((role) => TENANT_WIDE_ROLES.has(role));
}

export function isBranchWide(context: AccessContext) {
  return context.roles.some((role) => BRANCH_WIDE_ROLES.has(role));
}

export function isTutorOnly(context: AccessContext) {
  return Boolean(context.tutorId) && !isTenantWide(context) && !isBranchWide(context);
}

export function contextScope(context: AccessContext): Scope {
  if (isTenantWide(context)) return { type: "tenant" };
  if (context.branchIds.length > 0) return { type: "branches", branchIds: context.branchIds };
  if (context.studentId) return { type: "student", studentId: context.studentId };
  if (context.guardianId) return { type: "related" };
  return { type: "own", userId: context.userId };
}

export function canAccessScope(context: AccessContext, scope: Scope) {
  if (hasRole(context, [ROLES.PLATFORM_SUPER_ADMIN])) {
    return ["platform", "tenant", "branch", "branches"].includes(scope.type);
  }

  if (isTenantWide(context)) {
    return ["tenant", "branch", "branches", "student", "tutor", "own", "related"].includes(scope.type);
  }

  switch (scope.type) {
    case "platform":
      return false;
    case "tenant":
      return false;
    case "branch":
      return context.branchIds.includes(scope.branchId);
    case "branches":
      return scope.branchIds.some((branchId) => context.branchIds.includes(branchId));
    case "student":
      return context.studentId === scope.studentId;
    case "tutor":
      return context.tutorId === scope.tutorId;
    case "related":
      return context.guardianId !== null;
    case "own":
      return context.userId === scope.userId;
  }
}

export function branchWhere(context: AccessContext) {
  return isTenantWide(context)
    ? { tenantId: context.tenantId }
    : { tenantId: context.tenantId, branchId: { in: context.branchIds } };
}

async function linkedStudentIds(context: AccessContext) {
  if (!context.guardianId) return [] as string[];
  const links = await prisma.studentGuardian.findMany({
    where: { tenantId: context.tenantId, guardianId: context.guardianId, status: "ACTIVE" },
    select: { studentId: true },
  });
  return links.map((link) => link.studentId);
}

export async function studentWhere(context: AccessContext): Promise<Prisma.StudentWhereInput> {
  if (isTenantWide(context)) return { tenantId: context.tenantId };
  if (context.studentId) return { tenantId: context.tenantId, id: context.studentId };
  if (context.guardianId) {
    return { tenantId: context.tenantId, id: { in: await linkedStudentIds(context) } };
  }
  return {
    tenantId: context.tenantId,
    branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] },
  };
}

export async function classWhere(context: AccessContext): Promise<Prisma.ClassWhereInput> {
  if (isTenantWide(context)) return { tenantId: context.tenantId };
  if (context.tutorId) return { tenantId: context.tenantId, tutorId: context.tutorId };
  if (context.studentId) {
    return {
      tenantId: context.tenantId,
      enrollments: { some: { studentId: context.studentId } },
    };
  }
  if (context.guardianId) {
    return {
      tenantId: context.tenantId,
      enrollments: { some: { studentId: { in: await linkedStudentIds(context) } } },
    };
  }
  return {
    tenantId: context.tenantId,
    branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] },
  };
}

export async function sessionWhere(context: AccessContext): Promise<Prisma.SessionWhereInput> {
  if (isTenantWide(context)) return { tenantId: context.tenantId };
  if (context.tutorId) return { tenantId: context.tenantId, tutorId: context.tutorId };
  if (context.studentId) {
    return {
      tenantId: context.tenantId,
      OR: [
        { class: { enrollments: { some: { studentId: context.studentId } } } },
        { studentId: context.studentId },
      ],
    };
  }
  if (context.guardianId) {
    const ids = await linkedStudentIds(context);
    return {
      tenantId: context.tenantId,
      OR: [
        { class: { enrollments: { some: { studentId: { in: ids } } } } },
        { studentId: { in: ids } },
      ],
    };
  }
  return {
    tenantId: context.tenantId,
    branchId: { in: context.branchIds.length ? context.branchIds : ["__none__"] },
  };
}

async function hasActiveParentLink(
  context: AccessContext,
  studentId: string,
  capability: "view" | "attendance" | "schedule" | "book" | "pay",
) {
  if (!context.guardianId) return false;
  const link = await prisma.studentGuardian.findFirst({
    where: {
      tenantId: context.tenantId,
      guardianId: context.guardianId,
      studentId,
      status: "ACTIVE",
    },
  });
  if (!link) return false;
  if (capability === "attendance") return link.canViewAttendance;
  if (capability === "schedule") return link.canViewSchedule;
  if (capability === "book") return link.canBook;
  if (capability === "pay") return link.canPay;
  return link.canViewProgress;
}

export type StudentCapability = "view" | "attendance" | "schedule" | "book" | "pay";

export async function canAccessStudent(
  context: AccessContext,
  studentId: string,
  capability: StudentCapability = "view",
) {
  if (isTenantWide(context)) return true;

  if (context.studentId === studentId) return true;

  if (context.guardianId) {
    return hasActiveParentLink(context, studentId, capability);
  }

  if (isBranchWide(context)) {
    const student = await prisma.student.findFirst({
      where: { id: studentId, tenantId: context.tenantId },
      select: { branchId: true },
    });
    if (student?.branchId && context.branchIds.includes(student.branchId)) return true;
  }

  if (context.tutorId) {
    const [enrollment, privateSession] = await Promise.all([
      prisma.classStudent.findFirst({
        where: {
          studentId,
          class: { tenantId: context.tenantId, tutorId: context.tutorId },
        },
      }),
      prisma.session.findFirst({
        where: {
          tenantId: context.tenantId,
          tutorId: context.tutorId,
          studentId,
          type: "private",
        },
      }),
    ]);
    return Boolean(enrollment || privateSession);
  }

  return false;
}

export async function canAccessSession(context: AccessContext, sessionId: string) {
  if (isTenantWide(context)) return true;
  const session = await prisma.session.findFirst({
    where: { id: sessionId, tenantId: context.tenantId },
    select: { branchId: true, tutorId: true, classId: true },
  });
  if (!session) return false;
  if (isBranchWide(context) && session.branchId && context.branchIds.includes(session.branchId)) {
    return true;
  }
  if (context.tutorId && session.tutorId === context.tutorId) return true;
  return false;
}
