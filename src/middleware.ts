import { defineMiddleware } from 'astro:middleware';

/**
 * El runtime de sesiones se inicializa antes que el middleware:
 * en CADA request copiamos el usuario de sesión a locals.user.
 * Las páginas/tests sin middleware reciben `Astro.locals` vacío → null.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.user = (await context.session?.get('user')) ?? null;
  const cart = (await context.session?.get('cart')) ?? [];
  context.locals.cartCount = cart.reduce((total, item) => total + item.qty, 0);
  return next();
});
