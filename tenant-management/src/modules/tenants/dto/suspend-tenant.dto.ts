import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SuspendTenantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @IsString()
  @IsIn(['billing', 'violation', 'security', 'other'])
  category!: string;
}
