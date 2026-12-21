// The owner token: a browser's secret key to what it made (its packs, its companies).
// No accounts: whoever holds the token is the owner. The server issues it, the browser keeps
// it (localStorage), and the database stores only its SHA-256.
import { createHash, randomBytes } from 'node:crypto';

/** 32 random bytes, base64url: what the server issues, and the only shape it accepts. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function newOwnerToken(): string {
  return randomBytes(32).toString('base64url');
}

export function isOwnerToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN.test(value);
}

/** Only this goes to the database: whoever reads the file can't pose as the owner. */
export function hashOwnerToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
