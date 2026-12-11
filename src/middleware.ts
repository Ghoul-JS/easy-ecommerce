import { defineMiddleware } from 'astro:middleware';

/**
 * El runtime de sesiones se inicializa antes que el middleware:
 * en CADA request copiamos el usuario de sesión a locals.user.
 * Las páginas/tests sin middleware reciben `Astro.locals` vacío → null.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  if (Object.hasOwn(context.locals, 'user')) {
    return next();
  }

  // En Astro 7 dev (`renderDevError`), el re-render interno de /404 y /500
  // corre el middleware sin registrar el provider de sesión, disparando
  // `[session] WARN` al tocar `context.session`. Evitamos accederlo ahí.
  if (
    import.meta.env.DEV &&
    (context.routePattern === '/404' || context.routePattern === '/500')
  ) {
    context.locals.user = null;
    context.locals.cartCount = 0;
    return next();
  }

  context.locals.user = (await context.session?.get('user')) ?? null;
  const cart = (await context.session?.get('cart')) ?? [];
  context.locals.cartCount = cart.reduce((total, item) => total + item.qty, 0);
  return next();
});
