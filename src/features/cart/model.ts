import { z } from 'zod';

/**
 * Ítem del carrito: REFERENCIA al catálogo (slug + cantidad).
 * Los precios NUNCA viven en la sesión — se hidratan desde DB en cada
 * render y se re-precifican server-side al hacer checkout (spec: cart).
 */
export interface CartItem {
  slug: string;
  qty: number;
}

/** Línea hidratada desde catálogo, lista para renderizar y para la preferencia MP. */
export interface CartLine {
  slug: string;
  qty: number;
  name: string;
  unitPrice: number;
  image: string;
  stock: number;
}

/**
 * Superficie mínima de sesión que necesita el carrito. Astro.Session cumple
 * estructuralmente; en tests la reemplaza un objeto plano.
 */
export interface CartSession {
  get(key: 'cart'): Promise<CartItem[] | undefined>;
  set(key: 'cart', value: CartItem[]): void;
}

/** POST /api/carrito — un solo endpoint con campo `intent` (patrón Fase 2). */
export const cartActionSchema = z
  .object({
    intent: z.enum(['add', 'update', 'remove']),
    slug: z.string().min(1),
    qty: z.coerce.number().int().min(1).optional(),
  })
  .refine((value) => value.intent === 'remove' || value.qty !== undefined, {
    message: 'La cantidad debe ser un número entero mayor a cero',
    path: ['qty'],
  });

export type CartAction = z.infer<typeof cartActionSchema>;

/** Mensajes en español para los issues de cartActionSchema (patrón Fase 2). */
export function cartActionError(issues: z.core.$ZodIssue[]): string {
  return issues.some((issue) => issue.path[0] === 'qty')
    ? 'La cantidad debe ser un número entero mayor a cero'
    : 'Datos de carrito inválidos';
}
