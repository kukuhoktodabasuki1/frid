import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { getAccessContext, type AccessContext } from "./access";
import type { RoleKey } from "./roles";
import type { PermissionKey } from "./permissions";

export type SessionUser = {
  userId: string;
  tenantId: string;
  name: string;
  email: string;
  roles: RoleKey[];
  permissions: PermissionKey[];
  branchIds: string[];
  studentId: string | null;
  guardianId: string | null;
  tutorId: string | null;
};

type LegacySessionUser = Omit<
  SessionUser,
  "permissions" | "branchIds" | "studentId" | "guardianId" | "tutorId"
> & {
  roles: string[];
};

const COOKIE = "bt_session";

function secret() {
  return process.env.AUTH_SECRET || "dev-secret-change-me";
}

function sign(value: string) {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

function timingSafeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function encodeSession(payload: SessionUser) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeSession(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig || !timingSafeEqual(sign(data), sig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as
      | SessionUser
      | LegacySessionUser;
    const roles = Array.isArray(parsed.roles) ? parsed.roles : [];
    return {
      userId: parsed.userId,
      tenantId: parsed.tenantId,
      name: parsed.name,
      email: parsed.email,
      roles: roles as RoleKey[],
      permissions: "permissions" in parsed && Array.isArray(parsed.permissions) ? parsed.permissions : [],
      branchIds: "branchIds" in parsed && Array.isArray(parsed.branchIds) ? parsed.branchIds : [],
      studentId: "studentId" in parsed ? parsed.studentId : null,
      guardianId: "guardianId" in parsed ? parsed.guardianId : null,
      tutorId: "tutorId" in parsed ? parsed.tutorId : null,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE)?.value);
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireRole(roles: string[]) {
  const session = await requireSession();
  if (!session.roles.some((r) => roles.includes(r))) {
    redirect("/login?error=forbidden");
  }
  return session;
}

export async function setSessionCookie(payload: SessionUser) {
  const store = await cookies();
  store.set(COOKIE, encodeSession(payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(COOKIE);
}

export async function authenticate(email: string, password: string): Promise<SessionUser | null> {
  const user = await prisma.user.findFirst({
    where: {
      email: email.toLowerCase().trim(),
      status: "active",
    },
  });
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return null;

  const access = await getAccessContext(user.id, user.tenantId);
  if (!access) return null;

  return sessionFromAccess(access, user.name, user.email);
}

export function sessionFromAccess(
  access: AccessContext,
  name: string,
  email: string,
): SessionUser {
  return {
    userId: access.userId,
    tenantId: access.tenantId,
    name,
    email,
    roles: access.roles,
    permissions: access.permissions,
    branchIds: access.branchIds,
    studentId: access.studentId,
    guardianId: access.guardianId,
    tutorId: access.tutorId,
  };
}

export function hasRole(session: SessionUser, roles: string[]) {
  return session.roles.some((r) => roles.includes(r as RoleKey));
}
