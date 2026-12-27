import { SetMetadata } from '@nestjs/common';

export const IDEMPOTENT_KEY = 'idempotent_route';
export const Idempotent = (routeName: string) => SetMetadata(IDEMPOTENT_KEY, routeName);
