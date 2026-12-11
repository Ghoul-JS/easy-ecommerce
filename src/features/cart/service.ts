import { env } from '../../env';
import { findBySlug } from '../catalog/repository';
import type { CartItem, CartLine, CartSession } from './model';

export interface DetailedCart {
  lines: CartLine[];
  subtotal: number;
  shipping: number;
  total: number;
}

export async function getCart(session: CartSession): Promise<CartItem[]> {
  return (await session.get('cart')) ?? [];
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.qty, 0);
}

/** Agrega un ítem; si el slug ya existe suma cantidades (sin duplicar). */
export async function addItem(session: CartSession, item: CartItem): Promise<void> {
  const cart = await getCart(session);
  const next = cart.some((i) => i.slug === item.slug)
    ? cart.map((i) => (i.slug === item.slug ? { ...i, qty: i.qty + item.qty } : i))
    : [...cart, item];
  session.set('cart', next);
}

/** Cambia la cantidad de un slug existente; slugs ajenos quedan intactos. */
export async function updateItem(
  session: CartSession,
  slug: string,
  qty: number,
): Promise<void> {
  const cart = await getCart(session);
  session.set(
    'cart',
    cart.map((i) => (i.slug === slug ? { ...i, qty } : i)),
  );
}

export async function removeItem(session: CartSession, slug: string): Promise<void> {
  const cart = await getCart(session);
  session.set(
    'cart',
    cart.filter((i) => i.slug !== slug),
  );
}

/**
 * Hidrata el carrito desde el catálogo VIGENTE: precios actuales, y los
 * slugs borrados simplemente desaparecen del render (y del checkout).
 * El envío solo aplica si hay al menos una línea.
 */
export async function getDetailedCart(session: CartSession): Promise<DetailedCart> {
  const cart = await getCart(session);
  const lines: CartLine[] = [];
  for (const item of cart) {
    const product = await findBySlug(item.slug);
    if (product) {
      lines.push({
        slug: item.slug,
        qty: item.qty,
        name: product.name,
        unitPrice: product.price,
        image: product.image,
        stock: product.stock,
      });
    }
  }
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
  const shipping = lines.length > 0 ? env.SHIPPING_COST_COP : 0;
  return { lines, subtotal, shipping, total: subtotal + shipping };
}
