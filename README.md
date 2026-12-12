# KLIPTA studio

Landing con lista de espera funcional, app (frontend completo, con datos de ejemplo) y panel de administración que controla cuándo se abre la app al público. Listo para desplegar en Netlify.

## Cómo funciona

Hay dos dominios sobre el mismo sitio:

| Dominio | Qué muestra |
|---|---|
| **Principal** (`tudominio.com`) | La página completa (la app). Si no sos admin y todavía no se abrió, te redirige **al instante** a la lista de espera. También aloja `/admin`. |
| **Subdominio** (`espera.tudominio.com`) | Solo la lista de espera. No tiene panel, ni app, ni API de administración. Cuando se abre al público, redirige al dominio principal. |

- Antes del lanzamiento el público no puede ver nada del dominio principal. Sus archivos (`/app/*`) devuelven 404. Lo decide el servidor en cada pedido con su propio reloj.
- Los administradores entran siempre al dominio principal, esté abierto o no (después de iniciar sesión en `/admin/login`).
- Cada email de la lista de espera se guarda en la base de datos (tabla `waitlist`, con restricción de único) antes de responder "Listo".
- En `/admin` (solo admins, contraseña + 2FA) elegís días/horas/minutos que faltan y programás la apertura, o abrís/bloqueás al instante. Cada cambio pide un código 2FA nuevo.

## Estructura

```
web/public/          Estáticos compartidos: estilos, marca, login admin, baja de la lista
web/waitlist/        Página de la lista de espera (la sirve la función en el subdominio)
web/app/             App KLIPTA (NO se publica como estático: viaja dentro de la función, detrás del bloqueo)
web/admin/           Panel de administración (ídem, solo con sesión admin)
netlify/functions/   Adaptador: la app Express como Netlify Function
server/              Lógica: sesiones, 2FA, bloqueo, lista de espera, límites
scripts/             CLI de administradores y generador de clave
test/                Suite de tests
netlify.toml         Publicación, rutas hacia la función y cabeceras de seguridad
```

## Activar en Netlify

1. **Importar el repo.** Netlify → Add new site → Import an existing project → GitHub → `klipta`. La configuración sale de `netlify.toml`; no hay que cambiar nada del build.
2. **Base de datos.** En el sitio, activá **Netlify DB** (Postgres). Netlify define `NETLIFY_DATABASE_URL` solo. También sirve cualquier Postgres si cargás su URL como `DATABASE_URL`.
3. **Dominios.** En Domain management agregá `tudominio.com` como dominio principal y `espera.tudominio.com` como dominio adicional del mismo sitio, y seguí las instrucciones de DNS de Netlify. (Hace falta un dominio propio: con solo `xxx.netlify.app` no hay forma de tener dos dominios.)
4. **Variables de entorno** (Site configuration → Environment variables):
   - `MAIN_HOST`: `tudominio.com` y `WAITLIST_HOST`: `espera.tudominio.com` (sin `https://`).
   - `DATA_KEY`: generala en tu computadora con `npm run gen:key`. Guardala en un gestor de contraseñas; si la perdés, los 2FA de los admins no se pueden descifrar y hay que recrearlos con `reset`.
   - Opcionales: `ALLOWED_HOSTS` (hosts extra), `SMTP_URL`, `MAIL_FROM`, `ADMIN_IP_ALLOWLIST`.
5. **Deploy.** Sin las variables obligatorias la función responde "Servicio no configurado" en vez de arrancar de forma insegura (el motivo queda en los logs de la función).
6. **Crear tu admin** (una sola vez, desde tu computadora, no hay ruta web para esto):
   ```bash
   npm install
   cp .env.example .env     # completá DATA_KEY (la misma de Netlify) y DATABASE_URL
   npx netlify env:get NETLIFY_DATABASE_URL     # pegá ese valor en DATABASE_URL
   npm run admin -- create
   ```
   Escaneá la clave en tu app de autenticación y confirmá el primer código.
7. Entrá a `https://tudominio.com/admin/login`. Programás o abrís el lanzamiento desde el panel.

Conviene que las variables sean solo del contexto "Production" para que los deploy previews no usen la base real.

## Desarrollo local

```bash
npm install
cp .env.example .env
npm run gen:key            # pegá el resultado en DATA_KEY
npm run admin -- create
npm run dev                # http://localhost:3000 (principal) y http://waitlist.localhost:3000 (lista de espera), con Postgres embebido (PGlite) en ./data
```

Otros comandos: `npm run admin -- list | reset | disable | enable`.

## API

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /api/waitlist` | público | Anota un email (límites, honeypot, respuesta idéntica si ya existe) |
| `GET /api/status` | público | `{launched, launchAt, serverNow}` |
| `POST /api/admin/login` | público | Usuario + contraseña + código 2FA |
| `/api/admin/*` | admin | Lanzamiento, lista de espera, CSV, avisos, sesiones, auditoría |

## Conectar la app a datos reales

`web/app/app.js` usa datos de ejemplo en el navegador. La app todavía no tiene cuentas de usuarios finales: antes de exponer datos reales, agregá autenticación en el servidor.

## Tests

```bash
npm test
```

Cubre el bloqueo (incluyendo ~25 variantes de salto de ruta), login, 2FA, CSRF, límites, lista de espera, cabeceras y el adaptador de Netlify.

## Marca

Assets en `web/public/assets/brand/`. El logo SVG usa Arial en el texto; confirmá la tipografía final según `README-brand-guidelines.txt`. Las fuentes web (Archivo, Geist) se cargan desde Google Fonts.
