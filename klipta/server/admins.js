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
  if (db.prepare('SELECT 1 FROM admins WHERE username = ?').get(username)) throw new Error('Ese usuario ya existe. Usá "reset" para cambiar su contraseña y 2FA.');
  const secret = generateSecret();
  const info = db
    .prepare('INSERT INTO admins (username, pass_hash, totp_enc, created_at) VALUES (?, ?, ?, ?)')
    .run(username, await hashPassword(password, config.scrypt), encrypt(secret, config.keys.enc), now);
  return { id: Number(info.lastInsertRowid), secret };
}

/** Nueva contraseña y nuevo 2FA para un admin existente. Cierra todas sus sesiones. */
export async function resetAdmin({ db, config, username, password }) {
  const admin = db.prepare('SELECT id, username FROM admins WHERE username = ?').get(username);
  if (!admin) throw new Error('No existe ese usuario.');
  const problem = passwordProblem(password, admin.username);
  if (problem) throw new Error(problem);
  const secret = generateSecret();
  db.prepare('UPDATE admins SET pass_hash = ?, totp_enc = ?, last_login_step = 0, last_stepup_step = 0, disabled = 0 WHERE id = ?').run(
    await hashPassword(password, config.scrypt),
    encrypt(secret, config.keys.enc),
    admin.id,
  );
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(admin.id);
  return { id: admin.id, secret };
}

export function setDisabled({ db, username, disabled }) {
  const info = db.prepare('UPDATE admins SET disabled = ? WHERE username = ?').run(disabled ? 1 : 0, username);
  if (!info.changes) throw new Error('No existe ese usuario.');
  if (disabled) db.prepare('DELETE FROM sessions WHERE admin_id = (SELECT id FROM admins WHERE username = ?)').run(username);
}
