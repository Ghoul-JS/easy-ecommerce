import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { findBySlug, reserveStock, upsertMany } from '../src/features/catalog/repository';
import type { CartLine } from '../src/features/cart/model';
import { OrderModel } from '../src/features/orders/model';
import * as ordersRepository from '../src/features/orders/repository';
import {
  applyPaymentResult,
  checkout,
  sweepExpired,
  SWEEP_MAX_AGE_MS,
} from '../src/features/orders/service';
import { FakeGateway } from '../src/features/payments/fake-gateway';
import type { AuthUser } from '../src/features/auth/service';
import type { Product } from '../src/features/catalog/model';

let mongod: MongoMemoryServer;

const user: AuthUser = { id: 'user-1', email: 'tester@test.com', role: 'customer' };

const product: Product = {
  slug: 'tester-orden',
  name: 'Tester Orden',
  description: 'Producto de prueba',
  price: 20_000,
  stock: 5,
  image: '/img/tester.svg',
};

const line: CartLine = {
  slug: product.slug,
  qty: 2,
  name: product.name,
  unitPrice: product.price,
  image: product.image,
  stock: product.stock,
};

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-orders-test'));
  await upsertMany([product]);
}, 120_000);

afterEach(async () => {
  await OrderModel.deleteMany({});
  await upsertMany([product]); // reset del stock
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('checkout', () => {
  it('creates a pending order, reserves stock and returns an init point', async () => {
    const gateway = new FakeGateway();
    const result = await checkout(user, [line], gateway);

    expect(result.ok).toBe(true);
    expect((await findBySlug(product.slug))?.stock).toBe(3); // 5 - 2

    const orders = await ordersRepository.findByUser(user.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      status: 'pending',
      email: user.email,
      shippingCost: 10_000,
      total: line.unitPrice * line.qty + 10_000,
      items: [{ slug: line.slug, qty: line.qty, unitPrice: line.unitPrice }],
    });
    // La preferencia se creó con la orden recién creada.
    expect(gateway.lastPreference?.orderId).toBe(orders[0]!.id);
  });

  it('rejects when stock is insufficient: no order, no stock change', async () => {
    const result = await checkout(user, [{ ...line, qty: 99 }], new FakeGateway());
    expect(result).toEqual({
      ok: false,
      error: 'Stock insuficiente para algunos productos de tu carrito',
    });
    expect(await ordersRepository.findByUser(user.id)).toHaveLength(0);
    expect((await findBySlug(product.slug))?.stock).toBe(5);
  });

  it('rejects an empty cart', async () => {
    const result = await checkout(user, [], new FakeGateway());
    expect(result).toEqual({ ok: false, error: 'Tu carrito está vacío' });
  });

  it('restores stock and cancels the order when the preference fails', async () => {
    const gateway = new FakeGateway();
    gateway.createPreferenceError = new Error('MP caído');

    await expect(checkout(user, [line], gateway)).rejects.toThrow('MP caído');

    const [order] = await ordersRepository.findByUser(user.id);
    expect(order?.status).toBe('cancelled');
    expect((await findBySlug(product.slug))?.stock).toBe(5); // restaurado
  });
});

describe('sweepExpired', () => {
  async function createOldPendingOrder(): Promise<string> {
    // El flujo real reserva el stock al crear la orden (checkout).
    await reserveStock([{ slug: product.slug, qty: 2 }]);
    const order = await ordersRepository.createOrder({
      userId: user.id,
      email: user.email,
      items: [{ ...line }],
      shippingCost: 10_000,
      total: line.unitPrice * line.qty + 10_000,
      status: 'pending',
    });
    // createdAt es IMMUTABLE en mongoose (timestamps): el $set de Mongoose lo
    // descarta en silencio, así que backdateamos con el driver nativo.
    await OrderModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(order.id) },
      { $set: { createdAt: new Date(Date.now() - SWEEP_MAX_AGE_MS - 60_000) } },
    );
    return order.id;
  }

  it('expires old pending orders and restores stock exactly once', async () => {
    const orderId = await createOldPendingOrder();

    expect(await sweepExpired()).toBe(1);
    expect((await ordersRepository.findById(orderId))?.status).toBe('expired');
    expect((await findBySlug(product.slug))?.stock).toBe(5); // restaurado

    // Segundo sweep: idempotente, NO restaura dos veces.
    expect(await sweepExpired()).toBe(0);
    expect((await findBySlug(product.slug))?.stock).toBe(5);
  });
});

describe('applyPaymentResult', () => {
  async function createPendingOrder(): Promise<string> {
    // El flujo real reserva el stock al crear la orden (checkout).
    await reserveStock([{ slug: product.slug, qty: 2 }]);
    const order = await ordersRepository.createOrder({
      userId: user.id,
      email: user.email,
      items: [{ ...line }],
      shippingCost: 10_000,
      total: line.unitPrice * line.qty + 10_000,
      status: 'pending',
    });
    return order.id;
  }

  it('marks the order as paid on approval', async () => {
    const orderId = await createPendingOrder();
    const applied = await applyPaymentResult({
      status: 'approved',
      orderId,
      paymentId: 'mp-123',
    });
    expect(applied).toBe(true);
    expect((await ordersRepository.findById(orderId))?.status).toBe('paid');
    // Pago aprobado: el stock reservado NO se devuelve.
    expect((await findBySlug(product.slug))?.stock).toBe(3);
  });

  it('rejects and restores stock on a rejected payment', async () => {
    const orderId = await createPendingOrder();
    const applied = await applyPaymentResult({
      status: 'rejected',
      orderId,
      paymentId: 'mp-456',
    });
    expect(applied).toBe(true);
    expect((await ordersRepository.findById(orderId))?.status).toBe('rejected');
    expect((await findBySlug(product.slug))?.stock).toBe(5); // restaurado
  });

  it('ignores a late rejection for an order already paid', async () => {
    const orderId = await createPendingOrder();
    await applyPaymentResult({ status: 'approved', orderId, paymentId: 'mp-1' });
    const applied = await applyPaymentResult({
      status: 'rejected',
      orderId,
      paymentId: 'mp-2',
    });
    expect(applied).toBe(false);
    expect((await ordersRepository.findById(orderId))?.status).toBe('paid');
  });

  it('ignores notifications for unknown orders', async () => {
    const applied = await applyPaymentResult({
      status: 'approved',
      orderId: '64b000000000000000000000',
      paymentId: 'mp-789',
    });
    expect(applied).toBe(false);
  });
});
