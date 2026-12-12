import nodemailer from 'nodemailer';

/**
 * Envío de avisos de lanzamiento. SMTP_URL puede ser:
 *   smtps://usuario:clave@smtp.proveedor.com:465   (producción)
 *   json                                           (pruebas: no envía, solo arma el mensaje)
 * Sin SMTP_URL no hay mailer y el botón de avisar queda deshabilitado.
 */
export function createMailer(config) {
  if (!config.smtpUrl) return null;
  const transport = config.smtpUrl === 'json' ? nodemailer.createTransport({ jsonTransport: true }) : nodemailer.createTransport(config.smtpUrl);
  return {
    async sendLaunch(to, token) {
      const home = `${config.mainOrigin}/`;
      const unsub = `${config.waitlistOrigin}/unsubscribe/${token}`;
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
