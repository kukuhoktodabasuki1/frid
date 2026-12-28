import "server-only";

import { createHash } from "node:crypto";
import { prisma } from "./db";

export function hashRequest(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload ?? {})).digest("hex");
}

export type IdempotencyBegin =
  | { replay: true; status: "COMPLETED" | "PROCESSING" | "CONFLICT"; message: string }
  | { replay: false; recordId: string };

/**
 * Port sederhana dari modul idempotency tenant-management untuk server action.
 * Key dikirim lewat hidden field, unik per (key, route, actor).
 */
export async function beginIdempotency(params: {
  key: string;
  route: string;
  actorId: string;
  tenantId: string;
  requestHash: string;
  ttlSeconds?: number;
}): Promise<IdempotencyBegin> {
  const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 60 * 60 * 24) * 1000);
  try {
    const created = await prisma.idempotencyKey.create({
      data: {
        key: params.key,
        route: params.route,
        actorId: params.actorId,
        tenantId: params.tenantId,
        requestHash: params.requestHash,
        status: "PROCESSING",
        expiresAt,
      },
    });
    return { replay: false, recordId: created.id };
  } catch (error) {
    if ((error as { code?: string })?.code !== "P2002") throw error;
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key_route_actorId: { key: params.key, route: params.route, actorId: params.actorId } },
    });
    if (!existing) throw error;
    if (existing.requestHash !== params.requestHash) {
      return { replay: true, status: "CONFLICT", message: "Idempotency key dipakai ulang dengan isi berbeda." };
    }
    if (existing.status === "COMPLETED") {
      return { replay: true, status: "COMPLETED", message: "Permintaan ini sudah diproses sebelumnya." };
    }
    return { replay: true, status: "PROCESSING", message: "Permintaan dengan key ini masih diproses." };
  }
}

export async function completeIdempotency(recordId: string, responseCode: number, responseBody: string) {
  await prisma.idempotencyKey.update({
    where: { id: recordId },
    data: { status: "COMPLETED", responseCode, responseBody, errorBody: null },
  });
}

export async function failIdempotency(recordId: string, responseCode: number, errorBody: string) {
  await prisma.idempotencyKey.update({
    where: { id: recordId },
    data: { status: responseCode >= 500 ? "FAILED" : "COMPLETED", responseCode, errorBody },
  });
}
