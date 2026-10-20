import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestMongo, MongoMemoryServer } from './helpers/memory-server';
import mongoose from 'mongoose';
import { connectDB } from '../src/lib/db';
import { upsertMany } from '../src/features/catalog/repository';
import { products } from '../scripts/seed-data';
import ProductCard from '../src/features/catalog/components/ProductCard.astro';
import IndexPage from '../src/pages/index.astro';
import ProductPage from '../src/pages/productos/[slug].astro';
import type { Product } from '../src/features/catalog/model';

let mongod: MongoMemoryServer;

const product: Product = products[0]!;

beforeAll(async () => {
  mongod = await createTestMongo();
  await connectDB(mongod.getUri('ecommerce-test'));
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('product card', () => {
  it('renders name, price and link', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(ProductCard, {
      props: { product },
    });
    expect(html).toContain(product.name);
    // COP formatting (Intl es-CO) — assert the digits only, the currency
    // symbol separator can vary across ICU versions (NBSP vs space).
    expect(html).toContain('29.900');
    expect(html).toContain(`/productos/${product.slug}`);
  });
});

describe('catalog index page', () => {
  it('shows an empty state when there are no products', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);
    expect(html).toContain('No hay productos disponibles todavía');
  });

  it('lists product cards when products exist', async () => {
    await upsertMany(products);
    const container = await AstroContainer.create();
    const html = await container.renderToString(IndexPage);
    expect(html).toContain(product.name);
    expect(html).toContain('/productos/');
  });
});

describe('product detail page', () => {
  it('renders the product for an existing slug', async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(ProductPage, {
      params: { slug: product.slug },
    });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(product.name);
    expect(html).toContain(product.description);
  });

  it('responds 404 for an unknown slug', async () => {
    const container = await AstroContainer.create();
    const response = await container.renderToResponse(ProductPage, {
      params: { slug: 'no-existe' },
    });
    expect(response.status).toBe(404);
  });
});
