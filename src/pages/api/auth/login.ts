import type { APIRoute } from 'astro';
import {
  credentialsError,
  credentialsSchema,
  login,
} from '../../../features/auth/service';

/**
 * POST / Redirect / GET: en éxito inicia sesión y va a /cuenta;
 * en fallo redirige a /login con un mensaje GENÉRICO (no revela
 * si el email existe o si falló la contraseña).
 */
export const POST: APIRoute = async ({ request, session, redirect }) => {
  const formData = await request.formData();
  const parsed = credentialsSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return redirect(
      `/login?error=${encodeURIComponent(credentialsError(parsed.error.issues))}`,
    );
  }

  const result = await login(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    return redirect(`/login?error=${encodeURIComponent(result.error)}`);
  }

  session?.set('user', result.user);
  return redirect('/cuenta');
};
