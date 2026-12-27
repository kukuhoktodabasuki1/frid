import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const PREFIX = 'v1';

@Injectable()
export class ConfigCryptoService {
  private key(): Buffer {
    const raw = process.env.CONFIG_ENCRYPTION_KEY_BASE64;
    if (!raw) {
      throw new InternalServerErrorException('CONFIG_ENCRYPTION_KEY_BASE64 is not configured');
    }
    const buf = Buffer.from(raw, 'base64');
    if (buf.length !== 32) {
      throw new InternalServerErrorException('CONFIG_ENCRYPTION_KEY_BASE64 must decode to 32 bytes');
    }
    return buf;
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  decrypt(payload: string): string {
    const [ver, ivB64, tagB64, dataB64] = payload.split(':');
    if (ver !== PREFIX || !ivB64 || !tagB64 || !dataB64) {
      throw new InternalServerErrorException('Invalid encrypted config payload');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const out = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    return out.toString('utf8');
  }
}
