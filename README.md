# KLIPTA studio

Landing con lista de espera funcional, app (frontend completo, con datos de ejemplo) y panel de administración que controla cuándo se abre la app al público. Listo para desplegar en Netlify.

## Cómo funciona

Todo vive en **un solo dominio**:

| Ruta | Qué muestra |
|---|---|
| `/` | La app. Si no sos admin y todavía no se abrió, te redirige **al instante** a `/waitlist`. |
| `/waitlist` | La lista de espera (pública). Cuando se abre al público, redirige a `/`. |
| `/admin`, `/login`, `/cuenta` | Panel de administración y cuentas. |

- Antes del lanzamiento el público no puede ver nada de la app. Sus archivos (`/app/*`) devuelven 404. Lo decide el servidor en cada pedido con su propio reloj.
- **Sin ningún admin configurado, todo el mundo cae en `/waitlist`.** Para empezar no hace falta `ADMIN_EMAILS` ni crear un admin.
- Los administradores ven la app siempre, esté abierta o no. Para vos, lo más simple es **«Continuar con Google»** en `/login` con el correo de `ADMIN_EMAILS`: te lleva a la app y podés abrir `/admin`. Cualquier otra cuenta de Google queda en `/waitlist` hasta el lanzamiento.
- Cada email de la lista de espera se guarda en la base de datos (tabla `waitlist`, con restricción de único) antes de responder "Listo".
- En `/admin` (solo admins, contraseña + 2FA) elegís días/horas/minutos que faltan y programás la apertura, o abrís/bloqueás al instante. Cada cambio pide un código 2FA nuevo.

## Estructura

```
web/public/          Estáticos compartidos: estilos, marca, login admin, baja de la lista
web/auth/            Páginas de ingreso (/login) y cuenta (/cuenta)
web/legal/           Textos legales en Markdown (ver «Parte legal»)
web/waitlist/        Página de la lista de espera (la sirve la función en /waitlist)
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
2. **Base de datos.** En el sitio, activá **Netlify DB** (Postgres). Netlify define `NETLIFY_DB_URL` solo (también se acepta el nombre anterior `NETLIFY_DATABASE_URL`). También sirve cualquier Postgres si cargás su URL como `DATABASE_URL`.
3. **Dominio (opcional).** Funciona con la URL `xxx.netlify.app` tal cual. Si querés un dominio propio, agregalo en Domain management y seguí las instrucciones de DNS.
4. **Variables de entorno** (Site configuration → Environment variables):
   - **Obligatorias, solo dos:** `DATA_KEY` y la base de datos (paso 2).
   - `DATA_KEY`: generala en tu computadora con `npm run gen:key`. Guardala en un gestor de contraseñas; si la perdés, los 2FA de los admins no se pueden descifrar y hay que recrearlos con `reset`.
   - `ADMIN_EMAILS` (se puede dejar para después): tu correo (`guilleschnell47@gmail.com`). Es el único que puede tener acceso a la app y al panel. Varios se separan con coma.
   - `SMTP_URL` y `MAIL_FROM`: necesarios para mandar correos a la lista y los de confirmación de cuenta (ver «Correos»).
   - Opcionales: `SITE_URL` (dirección pública para los enlaces de los correos, ej. `https://tudominio.com`; si no está se usa la `URL` que define Netlify), `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (ver «Cuentas y acceso»), `ALLOWED_HOSTS` (restringe los hosts aceptados, acepta comodín), `ADMIN_IP_ALLOWLIST`.
5. **Deploy.** Sin las variables obligatorias la función responde "Servicio no configurado" en vez de arrancar de forma insegura (la página indica qué falta; el detalle también queda en los logs de la función).
6. **Crear tu admin** (opcional por ahora; una sola vez, desde tu computadora, no hay ruta web para esto):
   ```bash
   npm install
   cp .env.example .env     # completá DATA_KEY (la misma de Netlify) y DATABASE_URL
   npx netlify env:get NETLIFY_DB_URL     # pegá ese valor en DATABASE_URL
   npm run admin -- create
   ```
   Escaneá la clave en tu app de autenticación y confirmá el primer código.
7. Entrá a `https://tudominio.com/admin/login` (o a tu `xxx.netlify.app/admin/login`). Programás o abrís el lanzamiento desde el panel.

Conviene que las variables sean solo del contexto "Production" para que los deploy previews no usen la base real.

## Correos a la lista de espera

En el panel, pestaña **Correos**: escribís asunto y mensaje, ingresás un código 2FA y se envía a toda la lista (de a 50, con una barra de progreso). Cada correo lleva el enlace para darse de baja. Si cerrás la pestaña, una función programada (`send-queue`, cada 5 minutos) termina el envío. Un correo nunca se manda dos veces a la misma persona. Necesita `SMTP_URL` (Resend, Brevo, Mailgun, etc. ofrecen SMTP) y `MAIL_FROM` con un remitente verificado en ese proveedor.

## Aviso de lanzamiento automático

Cuando el sitio se abre al público (a mano desde el panel o porque llegó la hora programada), se manda **una sola vez** un correo a toda la lista de espera avisando que ya está abierto. Si abrís desde el panel sale al instante; si fue programado, lo manda la función `send-queue` en un máximo de 5 minutos. Bloquear y volver a abrir no repite el aviso, y nadie lo recibe dos veces. Hace falta `SMTP_URL` y `MAIL_FROM`; si todavía no los configuraste, el aviso espera y sale cuando los cargues. Se desactiva con `AUTO_LAUNCH_EMAIL=0`.

Ejemplo con Gmail (necesita una «contraseña de aplicación» de Google, con verificación en dos pasos activada): `SMTP_URL=smtps://tucorreo%40gmail.com:CONTRASEÑA_DE_APLICACION@smtp.gmail.com:465` (la `@` va como `%40`) y `MAIL_FROM=KLIPTA studio <tucorreo@gmail.com>`. Gmail permite unos 500 correos por día.

## Cuentas y acceso

- `tudominio.com/login`: crear cuenta o ingresar con **email y contraseña** (se confirma por un enlace al correo) o con **Google**.
- Una cuenta común **no da acceso a la app**: solo ve su página `/cuenta`.
- **Con Google:** si el correo verificado por Google está en `ADMIN_EMAILS`, la sesión es de administrador sin pedir 2FA (la protege tu cuenta de Google), y las acciones críticas del panel solo piden confirmar. Esas sesiones duran lo mismo que las demás y quedan registradas en la auditoría. Si preferís exigir siempre un código, entrá por contraseña + 2FA.
- El correo de `ADMIN_EMAILS`, ya confirmado, puede activar el acceso con contraseña: la primera vez crea su 2FA en `/cuenta` (escanea un QR en su app de autenticación) y desde entonces entra con un código de 6 dígitos. Sin ese código nadie obtiene permisos de administrador, aunque tenga la contraseña o la cuenta de Google. El ingreso `/admin/login` por CLI sigue funcionando.
- **Google**: en Google Cloud Console → APIs y servicios → Credenciales → ID de cliente OAuth (aplicación web). Origen autorizado: `https://tudominio.com`. URI de redirección: `https://tudominio.com/auth/google/callback`. Cargá `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en Netlify. Sin esas variables el botón no aparece.
- Todavía no hay «olvidé mi contraseña»; con Google no hace falta.

## Parte legal

La estructura está lista y los textos son marcadores provisionales:

- `web/legal/terms.md`, `privacy.md` y `cookies.md` (la lista está en `web/legal/docs.json`).
- Se muestran en páginas (`/legal/terms`, …) y en ventanas emergentes desde los enlaces de la lista de espera, el registro y el pie.
- La lista de espera y el registro exigen tildar la aceptación; se guarda la versión aceptada y la fecha.

Para cargarlos: reemplazá el contenido de cada `.md` y **borrá la línea `<!-- PENDIENTE ... -->`**. Formato admitido: títulos `#`, listas, negrita, cursiva, enlaces. Para sumar otro documento, agregalo a `docs.json`. Si cambia un texto obligatorio, cambia su versión.

## Desarrollo local

```bash
npm install
cp .env.example .env
npm run gen:key            # pegá el resultado en DATA_KEY
npm run admin -- create
npm run dev                # http://localhost:3000 (y /waitlist), con Postgres embebido (PGlite) en ./data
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
