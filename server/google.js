import crypto from 'node:crypto';
import { decrypt, encrypt, randomToken, safeEqual } from './crypto.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const COOKIE_TTL = 600;

/**
 * Inicio de sesión con Google (OpenID Connect, flujo con código + PKCE).
 * No hay estado en el servidor: state, nonce y verificador viajan cifrados en una cookie de 10 minutos.
 * El ID token llega directo desde Google por HTTPS (endpoint de tokens), y se validan emisor, destinatario,
 * vencimiento, nonce y que el correo esté verificado por Google.
 */
export function createGoogle({ config, clock = Date.now, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const cookieName = config.isProd ? '__Host-klipta_oauth' : 'klipta_oauth';
  const attrs = `Path=/; HttpOnly; SameSite=Lax${config.isProd ? '; Secure' : ''}`;
  const enabled = !!config.google;

  const readCookie = (req) => {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === cookieName) return part.slice(i + 1).trim();
    }
    return null;
  };

  return {
    enabled,
    clearCookie: () => `${cookieName}=; Max-Age=0; ${attrs}`,

    /** Devuelve { url, setCookie } para mandar al navegador a Google. */
    start({ redirectUri, consentVersion }) {
      const state = randomToken(24);
      const nonce = randomToken(24);
      const verifier = randomToken(48);
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      const sealed = encrypt(JSON.stringify({ state, nonce, verifier, consentVersion, exp: clock() + COOKIE_TTL * 1000 }), config.keys.enc);
      const q = new URLSearchParams({
        client_id: config.google.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email',
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return { url: `${AUTH_URL}?${q}`, setCookie: `${cookieName}=${sealed}; Max-Age=${COOKIE_TTL}; ${attrs}` };
    },

    /** Valida la vuelta de Google. Devuelve { sub, email, consentVersion } o lanza Error con un motivo corto. */
    async finish(req, { redirectUri }) {
      const sealed = readCookie(req);
      if (!sealed) throw new Error('sin_cookie');
      let saved;
      try {
        saved = JSON.parse(decrypt(sealed, config.keys.enc));
      } catch {
        throw new Error('cookie_invalida');
      }
      if (!(saved.exp > clock())) throw new Error('vencido');
      const { code, state } = req.query;
      if (typeof code !== 'string' || typeof state !== 'string' || code.length > 2048 || !safeEqual(state, saved.state)) throw new Error('state');

      const r = await fetchImpl(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: saved.verifier }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) throw new Error('token');
      const tok = await r.json();
      const parts = String(tok.id_token || '').split('.');
      if (parts.length !== 3) throw new Error('id_token');
      let claims;
      try {
        claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      } catch {
        throw new Error('id_token');
      }
      const okIss = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
      const audOk = claims.aud === config.google.clientId;
      if (!okIss || !audOk) throw new Error('emisor');
      if (!(Number(claims.exp) * 1000 > clock())) throw new Error('exp');
      if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, saved.nonce)) throw new Error('nonce');
      if (claims.email_verified !== true && claims.email_verified !== 'true') throw new Error('email_no_verificado');
      if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string') throw new Error('claims');
      return { sub: claims.sub, email: claims.email.toLowerCase(), consentVersion: saved.consentVersion };
    },
  };
}
