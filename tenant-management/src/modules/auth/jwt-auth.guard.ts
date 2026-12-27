import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { normalizeRole } from '../../common/decorators/roles.decorator';

type JwtPayload = {
  sub?: string;
  role?: AuthUser['role'];
  tenantId?: string;
  exp?: number;
  iat?: number;
  [key: string]: unknown;
};

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function base64UrlEncode(input: Buffer): string {
  return input
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Minimal HS256 JWT guard (no external auth dependency).
 * Expects Authorization: Bearer <jwt> with payload: { sub, role, tenantId? }.
 *
 * Configure via env:
 * - JWT_SECRET (required to enable guard)
 * - AUTH_DISABLED=true (dev only) injects a SUPER_ADMIN user when no token is provided
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers['authorization'];
    const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : null;

    const secret = process.env.JWT_SECRET;
    const authDisabled = process.env.AUTH_DISABLED === 'true';

    if (!token) {
      if (authDisabled) {
        req.user = {
          id: process.env.DEV_USER_ID ?? '00000000-0000-4000-8000-000000000001',
          role: normalizeRole(process.env.DEV_USER_ROLE) ?? 'SUPER_ADMIN',
          tenantId: process.env.DEV_TENANT_ID || undefined,
        } satisfies AuthUser;
        return true;
      }
      throw new UnauthorizedException('Missing bearer token');
    }

    if (!secret) {
      throw new UnauthorizedException('JWT_SECRET is not configured');
    }

    const parts = token.split('.');
    if (parts.length !== 3) throw new UnauthorizedException('Invalid token format');

    const [headerB64, payloadB64, signatureB64] = parts;
    let header: any;
    let payload: JwtPayload;
    try {
      header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
      payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
    } catch {
      throw new UnauthorizedException('Invalid token encoding');
    }

    if (header?.alg !== 'HS256' || header?.typ !== 'JWT') {
      throw new UnauthorizedException('Unsupported token');
    }

    const expected = createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest();
    const actual = base64UrlDecode(signatureB64);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new UnauthorizedException('Invalid token signature');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && nowSec >= payload.exp) {
      throw new UnauthorizedException('Token expired');
    }

    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Token missing sub');
    }
    if (!payload.role || typeof payload.role !== 'string') {
      throw new UnauthorizedException('Token missing role');
    }

    const role = normalizeRole(payload.role);
    if (!role) {
      throw new UnauthorizedException('Invalid role');
    }

    req.user = {
      id: payload.sub,
      role,
      tenantId: typeof payload.tenantId === 'string' ? payload.tenantId : undefined,
      branchId: typeof payload.branchId === 'string' ? payload.branchId : undefined,
    } satisfies AuthUser;

    return true;
  }
}

export function signDevJwt(payload: Omit<JwtPayload, 'iat' | 'exp'> & { expInSeconds?: number }, secret: string): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + (payload.expInSeconds ?? 60 * 60);
  const body = { ...payload, iat, exp };
  const headerB64 = base64UrlEncode(Buffer.from(JSON.stringify(header)));
  const payloadB64 = base64UrlEncode(Buffer.from(JSON.stringify(body)));
  const sig = createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest();
  return `${headerB64}.${payloadB64}.${base64UrlEncode(sig)}`;
}
