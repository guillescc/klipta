import nodemailer from 'nodemailer';
import { escapeHtml } from './markdown.js';

/**
 * Envío de avisos de lanzamiento. SMTP_URL puede ser:
 *   smtps://usuario:clave@smtp.proveedor.com:465   (producción)
 *   json                                           (pruebas: no envía, solo arma el mensaje)
 * Sin SMTP_URL no hay mailer y el botón de avisar queda deshabilitado.
 */
export function createMailer(config) {
  if (!config.smtpUrl) return null;
  const site = () => {
    if (!config.siteOrigin) throw new Error('Falta la dirección pública del sitio para armar los enlaces: definí SITE_URL (ej: https://tudominio.com).');
    return config.siteOrigin;
  };
  const transport = config.smtpUrl === 'json' ? nodemailer.createTransport({ jsonTransport: true }) : nodemailer.createTransport(config.smtpUrl);
  const footer = (unsub) => `\n\n--\nRecibís este mensaje porque te anotaste en la lista de espera de KLIPTA studio.\nSi no querés recibir más correos: ${unsub}\n`;
  return {
    /** Confirmación de correo al crear una cuenta. */
    async sendVerify(to, link) {
      return transport.sendMail({
        from: config.mailFrom,
        to,
        subject: 'Confirmá tu email en KLIPTA studio',
        text: `Para confirmar tu email y terminar de crear tu cuenta abrí este enlace (vale 24 horas):\n${link}\n\nSi no creaste una cuenta, ignorá este mensaje.\n`,
      });
    },
    /** Correo libre escrito desde el panel, con enlace de baja en cada mensaje. */
    async sendCampaign(to, token, { subject, body }) {
      const unsub = `${site()}/unsubscribe/${token}`;
      const html = `<div style="font:16px/1.6 system-ui,sans-serif;color:#1b1713">${body
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
        .join('')}<hr style="border:0;border-top:1px solid #ddd"><p style="font-size:12px;color:#777">Recibís este mensaje porque te anotaste en la lista de espera de KLIPTA studio. <a href="${unsub}">Darme de baja</a></p></div>`;
      return transport.sendMail({ from: config.mailFrom, to, subject, text: body + footer(unsub), html, headers: { 'List-Unsubscribe': `<${unsub}>` } });
    },
    async sendLaunch(to, token) {
      const home = `${site()}/`;
      const unsub = `${site()}/unsubscribe/${token}`;
      return transport.sendMail({
        from: config.mailFrom,
        to,
        subject: 'KLIPTA studio ya está abierto',
        text: `Ya podés entrar a KLIPTA studio:\n${home}\n\nRecibís este mensaje porque te anotaste en la lista de espera.\nSi no querés recibir más avisos: ${unsub}\n`,
        headers: { 'List-Unsubscribe': `<${unsub}>` },
      });
    },
  };
}
