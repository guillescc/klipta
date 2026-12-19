# Seguridad

## Modelo

- **Bloqueo de la app**: el servidor revisa `launch_at` contra su reloj en cada pedido. Nada del navegador influye. Los archivos de la app viven fuera de la carpeta pública.
- **Sesión de admin con Google**: solo si el correo, verificado por Google, está en `ADMIN_EMAILS` (y la IP está permitida, si hay lista). Esa sesión salta el segundo factor propio; las acciones críticas quedan en la auditoría.
- **Un solo dominio**: la lista de espera es la subpágina pública `/waitlist`. Panel, app y API de administración exigen sesión de admin (el resto recibe 404 o redirección a `/waitlist`). Las redirecciones son rutas relativas y, si se define `SITE_URL`, los enlaces de correos salen de la configuración y no de la cabecera Host. `ALLOWED_HOSTS` permite restringir los hosts aceptados.
- **Admins**: solo por CLI (desde tu computadora, con acceso a la base). Contraseña de 14+ caracteres con scrypt, 2FA TOTP obligatorio (secreto cifrado con AES-256-GCM), anti-reutilización de códigos, bloqueo exponencial por usuario y límite por IP (guardados en la base, valen entre todas las instancias y sobreviven reinicios), mensajes de error idénticos. Un código 2FA se consume de forma atómica: dos pedidos simultáneos no pueden usar el mismo.
- **Sesiones**: token aleatorio guardado como hash, cookie HttpOnly + SameSite=Strict (+ `__Host-` y Secure en producción), 30 min de inactividad, 8 h máximo, 5 sesiones por admin.
- **Acciones críticas** (cambiar el lanzamiento, enviar avisos): código 2FA nuevo de un solo uso, token CSRF, verificación de origen y registro de auditoría.
- **Cabeceras**: CSP estricta sin scripts inline, HSTS, `frame-ancestors 'none'`, lista de Hosts permitidos, `no-store` en páginas protegidas.
- **Cuentas**: contraseñas con scrypt, correo confirmado por enlace de un solo uso (guardado como hash), respuestas idénticas exista o no la cuenta, bloqueo por cuenta y por IP, sesiones con cookie SameSite=Strict y CSRF. Con Google (código + PKCE, state y nonce cifrados en cookie) se valida emisor, destinatario, vencimiento, nonce y correo verificado; si Google confirma un correo que alguien registró antes con contraseña sin confirmar, esa contraseña se anula.
- **Acceso a la app**: una cuenta común no tiene ninguno. Solo un correo de `ADMIN_EMAILS`, confirmado y con 2FA (TOTP, de un solo uso) obtiene sesión de administrador. La lista de correos vive en variables de entorno, no en el repo.
- **Lista de espera**: validación estricta, IP guardada solo como HMAC, exportación CSV con neutralización de fórmulas, baja por enlace con token.

## Recomendado

- Activar 2FA y protección de rama en la cuenta de GitHub.
- Definir `ADMIN_IP_ALLOWLIST` si tu IP es estable.
- No reutilizar la contraseña del admin. Guardar el secreto TOTP en un gestor.
- Hacer copias de la carpeta `DATA_DIR` y proteger `DATA_KEY` aparte.

## Límites conocidos

- La IP del visitante se toma de la cabecera que Netlify agrega (`x-nf-client-connection-ip`); `X-Forwarded-For` se ignora.
- Un atacante puede bloquear temporalmente tu usuario con intentos fallidos. La allowlist de IP lo evita.
- Sin doble confirmación de email en la lista de espera.
- Los correos a la lista salen en lotes de 50 (límite de tiempo de las funciones); el panel sigue solo y una función programada termina lo pendiente.
- Las cuentas comunes todavía no hacen nada dentro de la app y no hay recuperación de contraseña.
- La primera vez, quien controle el correo de `ADMIN_EMAILS` crea el 2FA. Protegé esa casilla (y su cuenta de Google) con verificación en dos pasos.
- SMTP y el despliegue en Netlify no se probaron contra servicios reales desde el entorno de desarrollo.
- Si perdés `DATA_KEY`, los 2FA guardados no se pueden recuperar (se recrean con `reset`).

Reportes: abrí un aviso privado de seguridad en el repositorio.
