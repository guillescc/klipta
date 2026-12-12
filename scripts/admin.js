// Administración de cuentas admin. Solo se puede ejecutar con acceso al servidor (shell + base de datos):
// no existe ninguna ruta web para crear ni elevar administradores.
import readline from 'node:readline/promises';
import { createAdmin, passwordProblem, resetAdmin, setDisabled, USERNAME_RE } from '../server/admins.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { otpauthUri, verifyTotp } from '../server/totp.js';

const [cmd, arg] = process.argv.slice(2);
const usage = `Uso: npm run admin -- <comando>

  create [usuario]    Crea un administrador (contraseña + 2FA obligatorio)
  reset <usuario>     Nueva contraseña y nuevo 2FA para un admin existente (cierra sus sesiones)
  list                Lista los administradores
  disable <usuario>   Desactiva un admin y cierra sus sesiones
  enable <usuario>    Reactiva un admin
`;

const config = loadConfig();
const db = openDb(config.dbTarget);

function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question).then((v) => { rl.close(); resolve(v); }, reject);
      return;
    }
    process.stdout.write(question);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\r' || c === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on('data', onData);
  });
}

async function askPassword(username) {
  for (;;) {
    const a = await askHidden('Contraseña (mínimo 14 caracteres, no se muestra): ');
    const problem = passwordProblem(a, username);
    if (problem) { console.log(`  ${problem}`); continue; }
    const b = await askHidden('Repetila: ');
    if (a !== b) { console.log('  No coinciden.'); continue; }
    return a;
  }
}

async function confirmEnrollment(username, secret, rl) {
  console.log('\nConfigurá la verificación en dos pasos en tu app de autenticación (Google Authenticator, Authy, 1Password, Aegis...).');
  console.log('Agregá una cuenta manualmente con esta clave (tipo: basada en tiempo):\n');
  console.log(`  Clave:  ${secret.match(/.{1,4}/g).join(' ')}`);
  console.log(`  URI:    ${otpauthUri({ secret, account: username })}\n`);
  for (let i = 0; i < 3; i++) {
    const code = (await rl.question('Ingresá el código de 6 dígitos que muestra la app: ')).trim();
    const step = verifyTotp(secret, code);
    if (step !== null) return step;
    console.log('  Código incorrecto.');
  }
  throw new Error('No se confirmó el 2FA. No se guardó nada.');
}

try {
  if (cmd === 'create') {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const username = (arg || (await rl.question('Usuario administrador: '))).trim();
    if (!USERNAME_RE.test(username)) throw new Error('Usuario inválido (3 a 32 caracteres: letras, números, . _ -).');
    if (await db.one('SELECT 1 FROM admins WHERE lower(username) = lower($1)', [username])) throw new Error('Ese usuario ya existe. Usá "reset".');
    const password = await askPassword(username);
    const { id, secret } = await createAdmin({ db, config, username, password });
    try {
      const step = await confirmEnrollment(username, secret, rl);
      await db.run('UPDATE admins SET last_login_step = $1 WHERE id = $2', [step, id]);
    } catch (e) {
      await db.run('DELETE FROM admins WHERE id = $1', [id]);
      throw e;
    }
    rl.close();
    console.log(`\nListo. Administrador "${username}" creado. Entrá en /admin/login (esperá al próximo código de tu app).`);
  } else if (cmd === 'reset') {
    if (!arg) throw new Error(usage);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    if (!(await db.one('SELECT 1 FROM admins WHERE lower(username) = lower($1)', [arg]))) throw new Error('No existe ese usuario.');
    const password = await askPassword(arg);
    const { id, secret } = await resetAdmin({ db, config, username: arg, password });
    const step = await confirmEnrollment(arg, secret, rl);
    await db.run('UPDATE admins SET last_login_step = $1 WHERE id = $2', [step, id]);
    rl.close();
    console.log('\nListo. Contraseña y 2FA actualizados. Se cerraron todas las sesiones de ese usuario.');
  } else if (cmd === 'list') {
    const rows = await db.all('SELECT username, disabled, created_at FROM admins ORDER BY id');
    if (!rows.length) console.log('No hay administradores.');
    for (const r of rows) console.log(`${r.username}\t${r.disabled ? 'desactivado' : 'activo'}\tcreado ${new Date(r.created_at).toISOString()}`);
  } else if (cmd === 'disable' || cmd === 'enable') {
    if (!arg) throw new Error(usage);
    await setDisabled({ db, username: arg, disabled: cmd === 'disable' });
    console.log(cmd === 'disable' ? 'Administrador desactivado y sesiones cerradas.' : 'Administrador reactivado.');
  } else {
    console.log(usage);
    process.exitCode = cmd ? 1 : 0;
  }
} catch (err) {
  console.error(`\n${err.message}`);
  process.exitCode = 1;
} finally {
  await db.close();
  process.stdin.pause();
}
