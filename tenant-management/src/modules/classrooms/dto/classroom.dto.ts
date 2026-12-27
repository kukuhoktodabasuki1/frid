import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ClassroomStatus } from '@prisma/client';

export class CreateClassroomDto {
  @IsString() @IsNotEmpty() @MaxLength(64)
  code!: string;

  @IsString() @IsNotEmpty() @MaxLength(255)
  name!: string;

  @IsOptional() @IsString() @MaxLength(50)
  type?: string;

  @Type(() => Number) @IsInt() @Min(1)
  capacity!: number;

  @IsOptional() @IsString() @MaxLength(100)
  building?: string;

  @IsOptional() @IsString() @MaxLength(50)
  floor?: string;

  @IsOptional() @IsString() @MaxLength(255)
  locationLabel?: string;

  @IsOptional() @IsString()
  locationNote?: string;

  @IsOptional() @IsArray()
  facilities?: string[];

  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class UpdateClassroomDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(50) type?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) capacity?: number;
  @IsOptional() @IsString() @MaxLength(100) building?: string | null;
  @IsOptional() @IsString() @MaxLength(50) floor?: string | null;
  @IsOptional() @IsString() @MaxLength(255) locationLabel?: string | null;
  @IsOptional() @IsString() locationNote?: string | null;
  @IsOptional() @IsArray() facilities?: string[];
  @IsOptional() metadata?: Record<string, unknown>;
}

export class ChangeClassroomStatusDto {
  @IsEnum(ClassroomStatus)
  status!: ClassroomStatus;

  @IsOptional() @IsString() @MaxLength(1000)
  reason?: string;
}

export class ListClassroomsQueryDto {
  @IsOptional() @IsEnum(ClassroomStatus) status?: ClassroomStatus;
  @IsOptional() @IsString() q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}
