# KLIPTA studio

Landing con lista de espera funcional, app (frontend completo, con datos de ejemplo), y panel de administración que controla cuándo se abre la app al público.

## Cómo funciona

- Antes del lanzamiento, el público solo ve la landing y la lista de espera. `/app` redirige a `/` y sus archivos devuelven 404. Lo decide el servidor en cada pedido con su propio reloj.
- Los administradores entran siempre a `/app`, esté abierta o no.
- En `/admin` (solo admins, con contraseña + 2FA) elegís días/horas/minutos que faltan y programás la apertura, o abrís/bloqueás al instante. Cada cambio pide un código 2FA nuevo.

## Estructura

```
server/        Express 5, SQLite (better-sqlite3), sesiones, 2FA, rate limits
web/public/    Landing, login admin, baja de la lista (públicos)
web/app/       App KLIPTA (detrás del bloqueo)
web/admin/     Panel de administración (detrás de sesión admin)
scripts/       CLI de administradores y generador de clave
test/          Suite de tests (node --test)
```

## Arranque local

```bash
npm install
cp .env.example .env
npm run gen:key            # pegá el resultado en DATA_KEY
npm run admin -- create    # crea tu admin y muestra el QR/secreto TOTP
npm run dev                # http://localhost:3000
```

Los administradores solo se crean por esa línea de comandos, en el servidor. No existe ninguna ruta HTTP para crear ni elevar admins.

Otros comandos: `npm run admin -- list | reset | disable | enable`.

## Variables de entorno

Ver `.env.example`. En producción el servidor no arranca sin `DATA_KEY` (32+ caracteres), `ALLOWED_HOSTS` y `TRUST_PROXY`.

## Despliegue

Necesita un disco persistente (SQLite) y una sola instancia.

```bash
docker compose up -d --build
```

Detrás de un proveedor con HTTPS (Render, Fly, Railway, nginx): `TRUST_PROXY=1`, `ALLOWED_HOSTS=tu.dominio`, volumen montado en `/data`. Creá el admin dentro del contenedor: `docker compose exec klipta node scripts/admin.js create`.

## API

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /api/waitlist` | público | Anota un email (límites, honeypot, respuesta idéntica si ya existe) |
| `GET /api/status` | público | `{launched, launchAt, serverNow}` |
| `POST /api/admin/login` | público | Usuario + contraseña + código 2FA |
| `/api/admin/*` | admin | Lanzamiento, lista de espera, CSV, avisos, sesiones, auditoría |

## Conectar la app a datos reales

`web/app/app.js` usa datos de ejemplo en el navegador. La app todavía no tiene cuentas de usuarios finales: cuando las agregues, sumá la autenticación en el servidor antes de exponer datos reales.

## Tests

```bash
npm test
```

Cubre el bloqueo (incluyendo ~25 variantes de salto de ruta), login, 2FA, CSRF, límites, lista de espera y cabeceras.

## Marca

Los assets están en `web/public/assets/brand/`. El logo SVG usa Arial en el texto; confirmá la tipografía final según `README-brand-guidelines.txt`. Las fuentes web (Archivo, Geist) se cargan desde Google Fonts.
