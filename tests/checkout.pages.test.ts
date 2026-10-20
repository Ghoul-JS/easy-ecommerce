import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import * as ordersRepository from '../src/features/orders/repository';
import CarritoPage from '../src/pages/carrito.astro';
import CuentaOrdenesPage from '../src/pages/cuenta/ordenes.astro';
import RetornoPage from '../src/pages/checkout/retorno.astro';
import type { AuthUser } from '../src/features/auth/service';
import type { Order } from '../src/features/orders/model';

let mongod: MongoMemoryServer;

const user: AuthUser = { id: 'user-1', email: 'tester@test.com', role: 'customer' };
const otherUser: AuthUser = { id: 'user-2', email: 'otro@test.com', role: 'customer' };

function orderFor(
  userId: string,
  status: Order['status'],
  itemName = 'Producto',
): Order {
  return {
    userId,
    email: 'x@test.com',
    items: [{ slug: 'p', name: itemName, unitPrice: 1000, qty: 2, image: '/i.svg' }],
    shippingCost: 10_000,
    total: 12_000,
    status,
  };
}

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-checkout-pages-test'));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('carrito page', () => {
  it('redirects guests to /login', async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(CarritoPage);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain('/login');
  });

  it('shows the empty state for a logged user without session cart', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(CarritoPage, { locals: { user } });
    expect(html).toContain('Tu carrito está vacío');
    expect(html).toContain('Ver catálogo');
  });
});

describe('cuenta/ordenes page', () => {
  it('redirects guests to /login', async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(CuentaOrdenesPage);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain('/login');
  });

  it('lists only the current user orders with status labels', async () => {
    await ordersRepository.createOrder(orderFor(user.id, 'paid'));
    await ordersRepository.createOrder(orderFor(user.id, 'pending'));
    await ordersRepository.createOrder(orderFor(otherUser.id, 'paid', 'Producto Ajeno'));

    const container = await AstroContainer.create();
    const html = await container.renderToString(CuentaOrdenesPage, { locals: { user } });
    expect(html).toContain('Pagada');
    expect(html).toContain('Pendiente');
    expect(html).toContain('12.000'); // total formateado
    expect(html).not.toContain('Producto Ajeno'); // no filtra órdenes ajenas
  });

  it('shows the empty state without orders', async () => {
    const container = await AstroContainer.create();
    // Tercer usuario sin órdenes (otherUser ya tiene una del test anterior).
    const freshUser: AuthUser = { id: 'user-3', email: 'sin-ordenes@test.com', role: 'customer' };
    const html = await container.renderToString(CuentaOrdenesPage, {
      locals: { user: freshUser },
    });
    expect(html).toContain('Todavía no hiciste ninguna compra');
  });
});

describe('checkout/retorno page', () => {
  it('redirects guests to /login', async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(RetornoPage);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain('/login');
  });

  it('explains a missing reference', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(RetornoPage, { locals: { user } });
    expect(html).toContain('No recibimos la referencia');
  });

  it('rejects an order that belongs to another user', async () => {
    const order = await ordersRepository.createOrder(orderFor(otherUser.id, 'pending'));
    const container = await AstroContainer.create();
    const html = await container.renderToString(RetornoPage, {
      locals: { user },
      request: new Request(`http://localhost/checkout/retorno?external_reference=${order.id}`),
    });
    expect(html).toContain('no pertenece a tu cuenta');
  });

  it('shows processing for a pending order and confirmation for a paid one', async () => {
    const pending = await ordersRepository.createOrder(orderFor(user.id, 'pending'));
    const paid = await ordersRepository.createOrder(orderFor(user.id, 'paid'));
    const container = await AstroContainer.create();

    const pendingHtml = await container.renderToString(RetornoPage, {
      locals: { user },
      request: new Request(`http://localhost/checkout/retorno?external_reference=${pending.id}`),
    });
    expect(pendingHtml).toContain('procesando tu pago');

    const paidHtml = await container.renderToString(RetornoPage, {
      locals: { user },
      request: new Request(`http://localhost/checkout/retorno?external_reference=${paid.id}`),
    });
    expect(paidHtml).toContain('Pago confirmado');
    expect(paidHtml).toContain('badge badge-ok');
  });
});
