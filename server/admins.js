import { encrypt, hashPassword } from './crypto.js';
import { generateSecret } from './totp.js';

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/i;

const COMMON = new Set(['password1234567', 'contraseña12345', '12345678901234', 'qwertyuiopasdf', 'administrador123', 'klipta-admin-123']);

/** Política de contraseña de administrador. Devuelve un texto con el problema o null si está bien. */
export function passwordProblem(password, username = '') {
  if (typeof password !== 'string' || password.length < 14) return 'La contraseña debe tener al menos 14 caracteres.';
  if (password.length > 256) return 'La contraseña es demasiado larga (máximo 256).';
  if (username && password.toLowerCase().includes(username.toLowerCase())) return 'La contraseña no puede contener el nombre de usuario.';
  if (new Set(password).size < 6) return 'Usá más variedad de caracteres.';
  if (COMMON.has(password.toLowerCase())) return 'Esa contraseña es demasiado común.';
  return null;
}

/** Crea un administrador. Es la ÚNICA forma de crear uno: no existe ninguna ruta HTTP para esto. */
export async function createAdmin({ db, config, username, password, now = Date.now() }) {
  if (!USERNAME_RE.test(username)) throw new Error('El usuario debe tener 3 a 32 caracteres: letras, números, punto, guion o guion bajo.');
  const problem = passwordProblem(password, username);
  if (problem) throw new Error(problem);
  if (await db.one('SELECT 1 FROM admins WHERE lower(username) = lower($1)', [username])) throw new Error('Ese usuario ya existe. Usá "reset" para cambiar su contraseña y 2FA.');
  const secret = generateSecret();
  const row = await db.one('INSERT INTO admins (username, pass_hash, totp_enc, created_at) VALUES ($1, $2, $3, $4) RETURNING id', [
    username,
    await hashPassword(password, config.scrypt),
    encrypt(secret, config.keys.enc),
    now,
  ]);
  return { id: row.id, secret };
}

/** Nueva contraseña y nuevo 2FA para un admin existente. Cierra todas sus sesiones. */
export async function resetAdmin({ db, config, username, password }) {
  const admin = await db.one('SELECT id, username FROM admins WHERE lower(username) = lower($1)', [username]);
  if (!admin) throw new Error('No existe ese usuario.');
  const problem = passwordProblem(password, admin.username);
  if (problem) throw new Error(problem);
  const secret = generateSecret();
  await db.run('UPDATE admins SET pass_hash = $1, totp_enc = $2, last_login_step = 0, last_stepup_step = 0, disabled = 0 WHERE id = $3', [
    await hashPassword(password, config.scrypt),
    encrypt(secret, config.keys.enc),
    admin.id,
  ]);
  await db.run('DELETE FROM sessions WHERE admin_id = $1', [admin.id]);
  return { id: admin.id, secret };
}

export async function setDisabled({ db, username, disabled }) {
  const changed = await db.run('UPDATE admins SET disabled = $1 WHERE lower(username) = lower($2)', [disabled ? 1 : 0, username]);
  if (!changed) throw new Error('No existe ese usuario.');
  if (disabled) await db.run('DELETE FROM sessions WHERE admin_id = (SELECT id FROM admins WHERE lower(username) = lower($1))', [username]);
}
