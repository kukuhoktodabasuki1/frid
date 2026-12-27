import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ActivateTenantDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reference?: string; // required when reactivating a suspended tenant (validated in service)
}
