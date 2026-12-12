import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
export const SCRYPT_DEFAULT = { N: 2 ** 15, r: 8, p: 1 };

const maxmem = (p) => 256 * p.N * p.r;

/** Hash de contraseña con scrypt (formato: scrypt$N$r$p$salt$hash). */
export async function hashPassword(password, params = SCRYPT_DEFAULT) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password).normalize('NFKC'), salt, 64, { N: params.N, r: params.r, p: params.p, maxmem: maxmem(params) });
  return ['scrypt', params.N, params.r, params.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, s, h] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const params = { N: Number(N), r: Number(r), p: Number(p) };
    if (!Number.isInteger(params.N) || params.N > 2 ** 17 || params.N < 2 ** 10) return false;
    const salt = Buffer.from(s, 'base64url');
    const expected = Buffer.from(h, 'base64url');
    const got = await scrypt(String(password).normalize('NFKC'), salt, expected.length, { ...params, maxmem: maxmem(params) });
    return crypto.timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

/** Cifrado autenticado (AES-256-GCM) para el secreto TOTP guardado en la base. */
export function encrypt(plain, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

export function decrypt(token, key) {
  const [v, iv, tag, ct] = String(token).split('.');
  if (v !== 'v1') throw new Error('formato de cifrado desconocido');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256hex = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const hmacHex = (key, data) => crypto.createHmac('sha256', key).update(String(data)).digest('hex');

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}
