# Seguridad

## Modelo

- **Bloqueo de la app**: el servidor revisa `launch_at` contra su reloj en cada pedido. Nada del navegador influye. Los archivos de la app viven fuera de la carpeta pública.
- **Admins**: solo por CLI. Contraseña de 14+ caracteres con scrypt, 2FA TOTP obligatorio (secreto cifrado con AES-256-GCM), anti-reutilización de códigos, bloqueo exponencial por usuario, límite por IP, mensajes de error idénticos.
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

- SQLite: una sola instancia.
- El bloqueo por intentos fallidos está en memoria y se reinicia con el servidor.
- Un atacante puede bloquear temporalmente tu usuario con intentos fallidos. La allowlist de IP lo evita.
- Sin doble confirmación de email en la lista de espera.
- La app no tiene cuentas de usuarios finales todavía.
- SMTP no se probó contra un servidor real.

Reportes: abrí un aviso privado de seguridad en el repositorio.
