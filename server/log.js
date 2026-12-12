// Logs en una línea JSON. No se registran emails, contraseñas, códigos ni cookies.
export function createLogger(scope) {
  const out = (level, msg, extra) => {
    if (process.env.NODE_ENV === 'test') return;
    console.log(JSON.stringify({ t: new Date().toISOString(), level, scope, msg, ...extra }));
  };
  return {
    info: (msg, extra) => out('info', msg, extra),
    warn: (msg, extra) => out('warn', msg, extra),
    error: (msg, extra) => out('error', msg, extra),
  };
}
