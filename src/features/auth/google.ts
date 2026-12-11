import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../env';

export const GOOGLE_OAUTH_COOKIE = 'nomade_google_oauth';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';

export type GoogleOAuthFrom = 'login' | 'registro';

export interface GoogleOAuthCookiePayload {
  state: string;
  codeVerifier: string;
  from: GoogleOAuthFrom;
}

const oauthCookieSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(1),
  from: z.enum(['login', 'registro']),
});

const googleTokenResponseSchema = z.object({
  access_token: z.string().min(1),
});

const googleUserInfoSchema = z.object({
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.boolean().optional().default(false),
});

export function parseOAuthFrom(raw: string | null | undefined): GoogleOAuthFrom {
  return raw === 'registro' ? 'registro' : 'login';
}

export function isGoogleAuthConfigured(
  cfg: { clientId?: string; clientSecret?: string } = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  },
): boolean {
  return Boolean(cfg.clientId?.trim() && cfg.clientSecret?.trim());
}

export function generateOAuthState(): string {
  return randomBytes(32).toString('base64url');
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function verifyOAuthState(expected: string, actual: string): boolean {
  if (!expected || !actual) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function resolveGoogleRedirectUri(appUrl: string): string {
  return new URL('/api/auth/google/callback', appUrl).toString();
}

export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

export function encodeOAuthCookie(payload: GoogleOAuthCookiePayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeOAuthCookie(
  raw: string | undefined | null,
): GoogleOAuthCookiePayload | null {
  if (!raw) return null;
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    const data: unknown = JSON.parse(json);
    const parsed = oauthCookieSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function exchangeGoogleCode(params: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    code_verifier: params.codeVerifier,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
  });

  const response = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`Google token exchange failed with status ${response.status}`);
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error('Google token exchange returned malformed JSON');
  }

  const parsed = googleTokenResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Google token exchange returned an invalid payload');
  }

  return { accessToken: parsed.data.access_token };
}

export async function fetchGoogleUserInfo(params: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ googleId: string; email: string; emailVerified: boolean }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const response = await fetchFn(GOOGLE_USERINFO_ENDPOINT, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Google userinfo request failed with status ${response.status}`);
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new Error('Google userinfo returned malformed JSON');
  }

  const parsed = googleUserInfoSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Google userinfo returned an invalid payload');
  }

  return {
    googleId: parsed.data.sub,
    email: parsed.data.email,
    emailVerified: parsed.data.email_verified,
  };
}
