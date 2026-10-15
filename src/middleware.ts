import { defineMiddleware } from 'astro:middleware';

/**
 * El runtime de sesiones se inicializa antes que el middleware:
 * en CADA request copiamos el usuario de sesión a locals.user.
 * Las páginas/tests sin middleware reciben `Astro.locals` vacío → null.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.user = (await context.session?.get('user')) ?? null;
  return next();
});
