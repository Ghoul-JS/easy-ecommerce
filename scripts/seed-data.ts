import type { Product } from '../src/features/catalog/model';

export const products: Product[] = [
  {
    slug: 'remera-basica-blanca',
    name: 'Remera Básica Blanca',
    description: 'Remera de algodón 100%, corte relajado, tallas S a XL.',
    price: 29900,
    stock: 50,
    image: '/img/remera-basica-blanca.svg',
  },
  {
    slug: 'remera-basica-negra',
    name: 'Remera Básica Negra',
    description: 'Remera de algodón 100%, corte relajado, tallas S a XL.',
    price: 29900,
    stock: 45,
    image: '/img/remera-basica-negra.svg',
  },
  {
    slug: 'jean-clasico-azul',
    name: 'Jean Clásico Azul',
    description: 'Jean de mezclilla con corte clásico y tiro medio.',
    price: 89900,
    stock: 30,
    image: '/img/jean-clasico-azul.svg',
  },
  {
    slug: 'zapatillas-casual',
    name: 'Zapatillas Casual',
    description: 'Zapatillas de lona, suela antideslizante, tallas 36 a 43.',
    price: 119900,
    stock: 20,
    image: '/img/zapatillas-casual.svg',
  },
  {
    slug: 'buzo-hoodie-gris',
    name: 'Buzo Hoodie Gris',
    description: 'Buzo con capucha, interior afelpado, unisex.',
    price: 79900,
    stock: 25,
    image: '/img/buzo-hoodie-gris.svg',
  },
  {
    slug: 'gorra-bordada',
    name: 'Gorra Bordada',
    description: 'Gorra ajustable con logo bordado, visera curva.',
    price: 39900,
    stock: 60,
    image: '/img/gorra-bordada.svg',
  },
];
