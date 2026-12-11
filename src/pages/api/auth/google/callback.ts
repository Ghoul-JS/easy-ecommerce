import type { APIRoute } from 'astro';
import { env } from '../../../../env';
import {
  decodeOAuthCookie,
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  GOOGLE_OAUTH_COOKIE,
  isGoogleAuthConfigured,
  resolveGoogleRedirectUri,
  verifyOAuthState,
} from '../../../../features/auth/google';
import { loginOrRegisterWithGoogle } from '../../../../features/auth/service';

export const GET: APIRoute = async ({ url, cookies, session, redirect }) => {
  const rawCookie = cookies.get(GOOGLE_OAUTH_COOKIE)?.value;
  cookies.delete(GOOGLE_OAUTH_COOKIE, { path: '/api/auth/google' });

  const parsedCookie = decodeOAuthCookie(rawCookie);
  const from = parsedCookie?.from ?? 'login';

  if (url.searchParams.get('error')) {
    return redirect(
      `/${from}?error=${encodeURIComponent('No se completó el inicio de sesión con Google.')}`,
      302,
    );
  }

  if (!isGoogleAuthConfigured()) {
    return redirect(
      `/${from}?error=${encodeURIComponent(
        'El inicio de sesión con Google todavía no está configurado en el servidor.',
      )}`,
      302,
    );
  }

  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';

  if (
    !parsedCookie ||
    !code ||
    !state ||
    !verifyOAuthState(parsedCookie.state, state)
  ) {
    return redirect(
      `/${from}?error=${encodeURIComponent(
        'La verificación con Google expiró o es inválida. Intentá de nuevo.',
      )}`,
      302,
    );
  }

  try {
    const redirectUri = resolveGoogleRedirectUri(env.APP_URL);
    const { accessToken } = await exchangeGoogleCode({
      code,
      codeVerifier: parsedCookie.codeVerifier,
      clientId: env.GOOGLE_CLIENT_ID!,
      clientSecret: env.GOOGLE_CLIENT_SECRET!,
      redirectUri,
    });

    const profile = await fetchGoogleUserInfo({ accessToken });
    const result = await loginOrRegisterWithGoogle(profile);

    if (!result.ok) {
      return redirect(`/${from}?error=${encodeURIComponent(result.error)}`, 302);
    }

    if (typeof session?.regenerate === 'function') {
      await session.regenerate();
    }
    session?.set('user', result.user);
    return redirect('/cuenta', 302);
  } catch {
    return redirect(
      `/${from}?error=${encodeURIComponent(
        'No pudimos iniciar sesión con Google. Intentá de nuevo.',
      )}`,
      302,
    );
  }
};
