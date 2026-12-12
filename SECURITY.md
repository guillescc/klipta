# Seguridad

## Modelo

- **Bloqueo de la app**: el servidor revisa `launch_at` contra su reloj en cada pedido. Nada del navegador influye. Los archivos de la app viven fuera de la carpeta pública.
- **Dos dominios**: el subdominio de la lista de espera solo atiende lo público (la página, `/api/waitlist`, `/api/status`, baja). Panel, app y API de administración devuelven 404 o redirigen ahí. Los destinos de las redirecciones salen de la configuración, nunca de la cabecera Host.
- **Admins**: solo por CLI (desde tu computadora, con acceso a la base). Contraseña de 14+ caracteres con scrypt, 2FA TOTP obligatorio (secreto cifrado con AES-256-GCM), anti-reutilización de códigos, bloqueo exponencial por usuario y límite por IP (guardados en la base, valen entre todas las instancias y sobreviven reinicios), mensajes de error idénticos. Un código 2FA se consume de forma atómica: dos pedidos simultáneos no pueden usar el mismo.
- **Sesiones**: token aleatorio guardado como hash, cookie HttpOnly + SameSite=Strict (+ `__Host-` y Secure en producción), 30 min de inactividad, 8 h máximo, 5 sesiones por admin.
- **Acciones críticas** (cambiar el lanzamiento, enviar avisos): código 2FA nuevo de un solo uso, token CSRF, verificación de origen y registro de auditoría.
- **Cabeceras**: CSP estricta sin scripts inline, HSTS, `frame-ancestors 'none'`, lista de Hosts permitidos, `no-store` en páginas protegidas.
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
- Los avisos salen en lotes de 50 por vez (límite de tiempo de las funciones): repetí la acción hasta que no queden pendientes.
- La app no tiene cuentas de usuarios finales todavía.
- SMTP y el despliegue en Netlify no se probaron contra servicios reales desde el entorno de desarrollo.
- Si perdés `DATA_KEY`, los 2FA guardados no se pueden recuperar (se recrean con `reset`).

Reportes: abrí un aviso privado de seguridad en el repositorio.
