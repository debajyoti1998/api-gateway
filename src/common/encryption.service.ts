import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const SALT = 'api-gateway-credential-salt-v1';
const IV_LEN = 12;
const TAG_LEN = 16;

/**
 * Authenticated symmetric encryption (AES-256-GCM) for secrets stored at rest,
 * such as injected upstream credentials. The key is derived from ENCRYPTION_KEY.
 *
 * Output format (base64): [ 12-byte IV | 16-byte auth tag | ciphertext ].
 */
@Injectable()
export class EncryptionService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const secret = config.get<string>('encryptionKey')!;
    if (secret === 'dev-insecure-encryption-key-change-me') {
      new Logger(EncryptionService.name).warn(
        'ENCRYPTION_KEY is unset — using an insecure default. Set a strong ENCRYPTION_KEY in production.',
      );
    }
    this.key = scryptSync(secret, SALT, 32);
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const enc = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString('base64');
  }

  decrypt(payload: string): string {
    const buf = Buffer.from(payload, 'base64');
    const iv = buf.subarray(0, IV_LEN);
    const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const enc = buf.subarray(IV_LEN + TAG_LEN);
    const decipher = createDecipheriv(ALGORITHM, this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString(
      'utf8',
    );
  }
}
