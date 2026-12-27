import { BadRequestException } from '@nestjs/common';

/** Normalize Indonesian phone into a canonical identity key (62xxxxxxxxx). */
export function normalizePhoneIdentity(phone: string): string {
  let digits = String(phone ?? '').replace(/[^\d]/g, '');
  if (!digits) throw new BadRequestException('Phone number is required');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  if (digits.length < 9 || digits.length > 15) {
    throw new BadRequestException('Phone number length is invalid');
  }
  return digits;
}
