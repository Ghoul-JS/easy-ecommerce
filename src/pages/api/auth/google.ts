import type { APIRoute } from 'astro';
import { env } from '../../../env';
import {
  buildGoogleAuthUrl,
  encodeOAuthCookie,
  generateOAuthState,
  generatePkcePair,
  GOOGLE_OAUTH_COOKIE,
  isGoogleAuthConfigured,
  parseOAuthFrom,
  resolveGoogleRedirectUri,
} from '../../../features/auth/google';

export const GET: APIRoute = async ({ url, cookies, redirect }) => {
  const from = parseOAuthFrom(url.searchParams.get('from'));

  if (!isGoogleAuthConfigured()) {
    return redirect(
      `/${from}?error=${encodeURIComponent(
        'El inicio de sesión con Google todavía no está configurado en el servidor.',
      )}`,
      302,
    );
  }

  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const redirectUri = resolveGoogleRedirectUri(env.APP_URL);

  cookies.set(
    GOOGLE_OAUTH_COOKIE,
    encodeOAuthCookie({ state, codeVerifier, from }),
    {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.APP_URL.startsWith('https://'),
      path: '/api/auth/google',
      maxAge: 600,
    },
  );

  const authUrl = buildGoogleAuthUrl({
    clientId: env.GOOGLE_CLIENT_ID!,
    redirectUri,
    state,
    codeChallenge,
  });

  return redirect(authUrl, 302);
};
