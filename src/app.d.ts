// Tipos globales de la app: augmentación de las interfaces vacías que declara Astro.
//
// IMPORTANTE: este archivo NO se llama env.d.ts a propósito. TypeScript excluye
// `foo.d.ts` del programa cuando existe un `foo.ts` homónimo en el mismo directorio
// (acá: src/env.ts), y esta augmentación dejaría de aplicar EN SILENCIO —
// el error típico es "Property 'user' does not exist on type 'Locals'".
declare namespace App {
  interface Locals {
    user: import('./features/auth/service').AuthUser | null;
    /** Total de ítems del carrito (para el contador del header). */
    cartCount?: number;
  }
  interface SessionData {
    user: import('./features/auth/service').AuthUser;
    /** Carrito del usuario: referencias al catálogo, precios SIEMPRE hidratados desde DB. */
    cart?: import('./features/cart/model').CartItem[];
  }
}
