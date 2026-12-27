import { ConflictException } from '@nestjs/common';
import { BranchStatus } from '@prisma/client';

const ALLOWED: Record<BranchStatus, BranchStatus[]> = {
  [BranchStatus.ACTIVE]: [BranchStatus.INACTIVE, BranchStatus.CLOSED],
  [BranchStatus.INACTIVE]: [BranchStatus.ACTIVE, BranchStatus.CLOSED],
  [BranchStatus.CLOSED]: [],
};

export function assertBranchTransition(from: BranchStatus, to: BranchStatus) {
  if (!ALLOWED[from].includes(to)) {
    throw new ConflictException(`Invalid branch status transition: ${from} -> ${to}`);
  }
}
