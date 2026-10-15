import { describe, expect, it } from 'vitest';
import { ProductModel, type Product } from '../src/features/catalog/model';

const validProduct: Product = {
  slug: 'remera-basica-blanca',
  name: 'Remera Básica Blanca',
  description: 'Remera de algodón 100%.',
  price: 29900,
  stock: 10,
  image: '/img/remera-basica-blanca.svg',
};

describe('product model validation', () => {
  it('accepts a valid product', async () => {
    const doc = new ProductModel(validProduct);
    await expect(doc.validate()).resolves.toBeUndefined();
  });

  it('rejects a negative price', async () => {
    const doc = new ProductModel({ ...validProduct, price: -1000 });
    await expect(doc.validate()).rejects.toMatchObject({
      errors: { price: expect.anything() },
    });
  });

  it('rejects a non-integer stock', async () => {
    const doc = new ProductModel({ ...validProduct, stock: 2.5 });
    await expect(doc.validate()).rejects.toMatchObject({
      errors: { stock: expect.anything() },
    });
  });

  it('rejects a missing slug', async () => {
    const doc = new ProductModel({ ...validProduct, slug: '' });
    await expect(doc.validate()).rejects.toMatchObject({
      errors: { slug: expect.anything() },
    });
  });
});
