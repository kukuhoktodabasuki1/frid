import { ConflictException } from '@nestjs/common';
import { ClassroomStatus } from '@prisma/client';

const ALLOWED: Record<ClassroomStatus, ClassroomStatus[]> = {
  [ClassroomStatus.AVAILABLE]: [ClassroomStatus.MAINTENANCE, ClassroomStatus.INACTIVE],
  [ClassroomStatus.MAINTENANCE]: [ClassroomStatus.AVAILABLE, ClassroomStatus.INACTIVE],
  [ClassroomStatus.INACTIVE]: [ClassroomStatus.AVAILABLE],
};

export function assertClassroomTransition(from: ClassroomStatus, to: ClassroomStatus) {
  if (!ALLOWED[from].includes(to)) {
    throw new ConflictException(`Invalid classroom status transition: ${from} -> ${to}`);
  }
}
