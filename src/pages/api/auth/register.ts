import type { APIRoute } from 'astro';
import {
  credentialsError,
  credentialsSchema,
  register,
} from '../../../features/auth/service';

export const POST: APIRoute = async ({ request, session, redirect }) => {
  const formData = await request.formData();
  const parsed = credentialsSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return redirect(
      `/registro?error=${encodeURIComponent(credentialsError(parsed.error.issues))}`,
    );
  }

  const result = await register(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    return redirect(`/registro?error=${encodeURIComponent(result.error)}`);
  }

  session?.set('user', result.user);
  return redirect('/cuenta');
};
