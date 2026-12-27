import { ConflictException } from '@nestjs/common';
import { TenantStatus } from '@prisma/client';

const ALLOWED: Record<TenantStatus, TenantStatus[]> = {
  [TenantStatus.REGISTERED]: [TenantStatus.ACTIVE, TenantStatus.DEACTIVATED],
  [TenantStatus.ACTIVE]: [TenantStatus.SUSPENDED, TenantStatus.DEACTIVATED],
  [TenantStatus.SUSPENDED]: [TenantStatus.ACTIVE, TenantStatus.DEACTIVATED],
  [TenantStatus.DEACTIVATED]: [],
};

export function assertTransition(from: TenantStatus, to: TenantStatus) {
  if (!ALLOWED[from].includes(to)) {
    throw new ConflictException(`Invalid status transition: ${from} -> ${to}`);
  }
}

export function canTransition(from: TenantStatus, to: TenantStatus): boolean {
  return ALLOWED[from].includes(to);
}
