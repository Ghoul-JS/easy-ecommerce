import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { upsertMany } from '../src/features/catalog/repository';
import {
  addItem,
  cartCount,
  getCart,
  getDetailedCart,
  removeItem,
  updateItem,
} from '../src/features/cart/service';
import type { CartItem, CartSession } from '../src/features/cart/model';
import type { Product } from '../src/features/catalog/model';

let mongod: MongoMemoryServer;

/** Sesión en memoria con la superficie mínima de CartSession. */
class FakeSession implements CartSession {
  private data = new Map<string, CartItem[]>();
  async get(key: 'cart'): Promise<CartItem[] | undefined> {
    return this.data.get(key);
  }
  set(key: 'cart', value: CartItem[]): void {
    this.data.set(key, value);
  }
}

const product: Product = {
  slug: 'tester-carrito',
  name: 'Tester Carrito',
  description: 'Producto de prueba',
  price: 15_000,
  stock: 10,
  image: '/img/tester.svg',
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-cart-test'));
  await upsertMany([product]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('cart mutations', () => {
  it('adds items and merges quantities for the same slug', async () => {
    const session = new FakeSession();
    await addItem(session, { slug: product.slug, qty: 2 });
    await addItem(session, { slug: product.slug, qty: 3 });
    expect(await getCart(session)).toEqual([{ slug: product.slug, qty: 5 }]);
  });

  it('updates quantity and removes items', async () => {
    const session = new FakeSession();
    await addItem(session, { slug: product.slug, qty: 2 });
    await addItem(session, { slug: 'otro-slug', qty: 1 });
    await updateItem(session, product.slug, 7);
    await removeItem(session, 'otro-slug');
    expect(await getCart(session)).toEqual([{ slug: product.slug, qty: 7 }]);
  });

  it('counts total items', () => {
    expect(cartCount([{ slug: 'a', qty: 2 }, { slug: 'b', qty: 3 }])).toBe(5);
    expect(cartCount([])).toBe(0);
  });
});

describe('getDetailedCart', () => {
  it('hydrates from the CURRENT catalog and drops unknown slugs', async () => {
    const session = new FakeSession();
    await addItem(session, { slug: product.slug, qty: 2 });
    await addItem(session, { slug: 'borrado-de-la-db', qty: 1 });

    const cart = await getDetailedCart(session);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({
      slug: product.slug,
      qty: 2,
      name: product.name,
      unitPrice: product.price,
    });
  });

  it('applies fixed shipping only when there are lines', async () => {
    const emptySession = new FakeSession();
    const empty = await getDetailedCart(emptySession);
    expect(empty.shipping).toBe(0);
    expect(empty.total).toBe(0);

    await addItem(emptySession, { slug: product.slug, qty: 2 });
    const cart = await getDetailedCart(emptySession);
    expect(cart.subtotal).toBe(product.price * 2);
    expect(cart.shipping).toBe(10_000); // default de SHIPPING_COST_COP
    expect(cart.total).toBe(cart.subtotal + cart.shipping);
  });
});
