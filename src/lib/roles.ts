export const ROLES = {
  PLATFORM_SUPER_ADMIN: "PLATFORM_SUPER_ADMIN",
  ORGANIZATION_OWNER: "ORGANIZATION_OWNER",
  BRANCH_MANAGER: "BRANCH_MANAGER",
  ADMIN: "ADMIN",
  ACADEMIC_COORDINATOR: "ACADEMIC_COORDINATOR",
  TUTOR: "TUTOR",
  FINANCE: "FINANCE",
  STUDENT: "STUDENT",
  PARENT: "PARENT",
} as const;

export type RoleKey = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<RoleKey, string> = {
  PLATFORM_SUPER_ADMIN: "Platform Super Admin",
  ORGANIZATION_OWNER: "Organization Owner",
  BRANCH_MANAGER: "Branch Manager",
  ADMIN: "Admin",
  ACADEMIC_COORDINATOR: "Academic Coordinator",
  TUTOR: "Tutor",
  FINANCE: "Finance",
  STUDENT: "Student",
  PARENT: "Parent / Guardian",
};

export const ALL_ROLE_KEYS = Object.values(ROLES) as RoleKey[];

export const TENANT_ROLE_KEYS = ALL_ROLE_KEYS.filter(
  (role) => role !== ROLES.PLATFORM_SUPER_ADMIN,
);
