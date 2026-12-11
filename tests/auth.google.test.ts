import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildGoogleAuthUrl,
  decodeOAuthCookie,
  encodeOAuthCookie,
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  generateOAuthState,
  generatePkcePair,
  isGoogleAuthConfigured,
  resolveGoogleRedirectUri,
  verifyOAuthState,
} from '../src/features/auth/google';
import { UserModel } from '../src/features/auth/model';
import { hashPassword } from '../src/features/auth/password';
import { upsertAdmin } from '../src/features/auth/repository';
import { login, loginOrRegisterWithGoogle } from '../src/features/auth/service';
import { connectDB } from '../src/lib/db';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';

describe('Google OAuth helpers (PKCE, state, URL, cookie)', () => {
  it('generatePkcePair creates a valid S256 code_verifier and code_challenge', () => {
    const first = generatePkcePair();
    const second = generatePkcePair();

    expect(first.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.codeVerifier).not.toBe(second.codeVerifier);

    const expectedChallenge = createHash('sha256')
      .update(first.codeVerifier, 'ascii')
      .digest('base64url');
    expect(first.codeChallenge).toBe(expectedChallenge);
  });

  it('generateOAuthState returns high-entropy base64url strings', () => {
    const a = generateOAuthState();
    const b = generateOAuthState();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it('verifyOAuthState compares in constant time and rejects mismatches or empty strings', () => {
    const state = generateOAuthState();
    expect(verifyOAuthState(state, state)).toBe(true);
    expect(verifyOAuthState(state, `${state.slice(0, -1)}X`)).toBe(false);
    expect(verifyOAuthState(state, 'short')).toBe(false);
    expect(verifyOAuthState('', '')).toBe(false);
    expect(verifyOAuthState(state, '')).toBe(false);
  });

  it('resolveGoogleRedirectUri builds the exact callback URL from APP_URL', () => {
    expect(resolveGoogleRedirectUri('http://localhost:4321')).toBe(
      'http://localhost:4321/api/auth/google/callback',
    );
    expect(resolveGoogleRedirectUri('https://nomade.store/')).toBe(
      'https://nomade.store/api/auth/google/callback',
    );
  });

  it('buildGoogleAuthUrl produces the expected Google OAuth 2.0 PKCE authorization URL', () => {
    const rawUrl = buildGoogleAuthUrl({
      clientId: 'client-123.apps.googleusercontent.com',
      redirectUri: 'https://nomade.store/api/auth/google/callback',
      state: 'state-xyz',
      codeChallenge: 'challenge-abc',
    });

    const parsed = new URL(rawUrl);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.pathname).toBe('/o/oauth2/v2/auth');
    expect(parsed.searchParams.get('client_id')).toBe(
      'client-123.apps.googleusercontent.com',
    );
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'https://nomade.store/api/auth/google/callback',
    );
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('scope')).toBe('openid email profile');
    expect(parsed.searchParams.get('state')).toBe('state-xyz');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-abc');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('prompt')).toBe('select_account');
  });

  it('isGoogleAuthConfigured checks both clientId and clientSecret', () => {
    expect(isGoogleAuthConfigured({ clientId: 'id', clientSecret: 'secret' })).toBe(true);
    expect(isGoogleAuthConfigured({ clientId: 'id', clientSecret: undefined })).toBe(false);
    expect(isGoogleAuthConfigured({ clientId: undefined, clientSecret: 'secret' })).toBe(
      false,
    );
    expect(isGoogleAuthConfigured({ clientId: '   ', clientSecret: 'secret' })).toBe(false);
  });

  it('encodeOAuthCookie and decodeOAuthCookie round-trip valid payloads and reject tampered values', () => {
    const payload = {
      state: 'state-abc',
      codeVerifier: 'verifier-def',
      from: 'registro' as const,
    };
    const encoded = encodeOAuthCookie(payload);
    expect(decodeOAuthCookie(encoded)).toEqual(payload);

    expect(decodeOAuthCookie(undefined)).toBeNull();
    expect(decodeOAuthCookie('')).toBeNull();
    expect(decodeOAuthCookie('not-valid-base64-json!!!')).toBeNull();

    const badFrom = Buffer.from(
      JSON.stringify({ state: 's', codeVerifier: 'v', from: 'admin' }),
      'utf8',
    ).toString('base64url');
    expect(decodeOAuthCookie(badFrom)).toBeNull();
  });
});

describe('Google OAuth HTTP clients (mocked fetchImpl)', () => {
  it('exchangeGoogleCode sends the PKCE token exchange request and returns accessToken', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'ya29.test-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await exchangeGoogleCode({
      code: 'auth-code-1',
      codeVerifier: 'verifier-1',
      clientId: 'client-id-1',
      clientSecret: 'client-secret-1',
      redirectUri: 'http://localhost:4321/api/auth/google/callback',
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({ accessToken: 'ya29.test-token' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe('https://oauth2.googleapis.com/token');
    expect(calledInit?.method).toBe('POST');
    const body = calledInit?.body as URLSearchParams;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('auth-code-1');
    expect(body.get('code_verifier')).toBe('verifier-1');
    expect(body.get('client_id')).toBe('client-id-1');
    expect(body.get('client_secret')).toBe('client-secret-1');
    expect(body.get('redirect_uri')).toBe('http://localhost:4321/api/auth/google/callback');
  });

  it('exchangeGoogleCode throws on non-200 status and malformed JSON', async () => {
    const failFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('invalid_grant', { status: 400 }));

    await expect(
      exchangeGoogleCode({
        code: 'bad',
        codeVerifier: 'v',
        clientId: 'id',
        clientSecret: 'sec',
        redirectUri: 'http://localhost:4321/api/auth/google/callback',
        fetchImpl: failFetch,
      }),
    ).rejects.toThrow(/400/);

    const badJsonFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('not-json', { status: 200 }));

    await expect(
      exchangeGoogleCode({
        code: 'c',
        codeVerifier: 'v',
        clientId: 'id',
        clientSecret: 'sec',
        redirectUri: 'http://localhost:4321/api/auth/google/callback',
        fetchImpl: badJsonFetch,
      }),
    ).rejects.toThrow(/malformed JSON/i);
  });

  it('fetchGoogleUserInfo fetches and validates the OpenID userinfo profile', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          sub: 'google-sub-123',
          email: 'Sofia@Example.com',
          email_verified: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const profile = await fetchGoogleUserInfo({
      accessToken: 'ya29.valid',
      fetchImpl: fetchMock,
    });

    expect(profile).toEqual({
      googleId: 'google-sub-123',
      email: 'Sofia@Example.com',
      emailVerified: true,
    });
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe('https://openidconnect.googleapis.com/v1/userinfo');
    expect((calledInit?.headers as Record<string, string>).Authorization).toBe(
      'Bearer ya29.valid',
    );
  });

  it('fetchGoogleUserInfo throws on non-200 status and malformed JSON/payload', async () => {
    const unauthorizedFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('unauthorized', { status: 401 }));

    await expect(
      fetchGoogleUserInfo({ accessToken: 'expired', fetchImpl: unauthorizedFetch }),
    ).rejects.toThrow(/401/);

    const badJsonFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{bad', { status: 200 }));

    await expect(
      fetchGoogleUserInfo({ accessToken: 'ok', fetchImpl: badJsonFetch }),
    ).rejects.toThrow(/malformed JSON/i);

    const missingSubFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ email: 'a@b.co', email_verified: true }), {
          status: 200,
        }),
      );

    await expect(
      fetchGoogleUserInfo({ accessToken: 'ok', fetchImpl: missingSubFetch }),
    ).rejects.toThrow(/invalid payload/i);
  });
});

describe('loginOrRegisterWithGoogle (MongoDB integration)', () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await createTestMongo();
    await connectDB(mongod.getUri('ecommerce-auth-google-test'));
    await UserModel.init();
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod?.stop();
  });

  it('creates a new customer without passwordHash and persists googleId', async () => {
    const result = await loginOrRegisterWithGoogle({
      googleId: 'google-new-001',
      email: 'Nueva@Example.com',
      emailVerified: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user.email).toBe('nueva@example.com');
    expect(result.user.role).toBe('customer');
    expect(result.user.id).toMatch(/^[0-9a-f]{24}$/);

    const stored = await UserModel.findById(result.user.id).select('+passwordHash').lean();
    expect(stored?.googleId).toBe('google-new-001');
    expect(stored?.passwordHash).toBeUndefined();
  });

  it('is idempotent on a second login with the same googleId', async () => {
    const first = await loginOrRegisterWithGoogle({
      googleId: 'google-idem-002',
      email: 'idem@example.com',
      emailVerified: true,
    });
    const second = await loginOrRegisterWithGoogle({
      googleId: 'google-idem-002',
      email: 'idem@example.com',
      emailVerified: true,
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.user.id).toBe(first.user.id);
    }
  });

  it('links googleId to an existing email/password admin preserving role and password', async () => {
    const passwordHash = await hashPassword('clave-admin-segura');
    await upsertAdmin('admin-google@example.com', passwordHash);

    const linked = await loginOrRegisterWithGoogle({
      googleId: 'google-admin-003',
      email: 'ADMIN-GOOGLE@example.com',
      emailVerified: true,
    });

    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.user.role).toBe('admin');
    expect(linked.user.email).toBe('admin-google@example.com');

    // La contraseña previa sigue funcionando después de vincular Google.
    const passwordLogin = await login('admin-google@example.com', 'clave-admin-segura');
    expect(passwordLogin.ok).toBe(true);
    if (passwordLogin.ok) {
      expect(passwordLogin.user.id).toBe(linked.user.id);
      expect(passwordLogin.user.role).toBe('admin');
    }
  });

  it('rejects an unverified Google email', async () => {
    const result = await loginOrRegisterWithGoogle({
      googleId: 'google-unverified-004',
      email: 'unverified@example.com',
      emailVerified: false,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Tu cuenta de Google debe tener el email verificado');
    }
  });

  it('rejects a conflicting googleId for an email already linked to another googleId', async () => {
    await loginOrRegisterWithGoogle({
      googleId: 'google-original-005',
      email: 'conflict@example.com',
      emailVerified: true,
    });

    const conflicting = await loginOrRegisterWithGoogle({
      googleId: 'google-different-006',
      email: 'conflict@example.com',
      emailVerified: true,
    });

    expect(conflicting.ok).toBe(false);
    if (!conflicting.ok) {
      expect(conflicting.error).toBe(
        'Este email ya está vinculado a otra cuenta de Google',
      );
    }
  });

  it('password login on a Google-only account returns the generic error cleanly', async () => {
    await loginOrRegisterWithGoogle({
      googleId: 'google-only-007',
      email: 'solo-google@example.com',
      emailVerified: true,
    });

    const result = await login('solo-google@example.com', 'cualquier-clave-123');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Email o contraseña incorrectos');
    }
  });
});
