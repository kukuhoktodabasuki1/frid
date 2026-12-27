import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { BranchStatus } from '@prisma/client';

export class ChangeBranchStatusDto {
  @IsEnum(BranchStatus)
  status!: BranchStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
