import { createHash } from 'crypto';

/** SHA-256 as lower-case hex. @public */
export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}
