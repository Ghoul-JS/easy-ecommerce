# ecommerce-easy

Ecommerce scaffold + catálogo (Fase 1) — Astro 7 SSR + MongoDB + Vitest + TypeScript strict.

## Requisitos

- Node.js >= 22.12 (probado con v24)
- Una base MongoDB: [MongoDB Atlas free tier](https://www.mongodb.com/atlas) (recomendado) o cualquier MongoDB 6+

## Setup

```bash
npm install
cp .env.example .env   # y completá MONGODB_URI con tu connection string
npm run seed           # crea/actualiza los productos de ejemplo (idempotente)
npm run dev            # http://localhost:4321
```

Si falta `MONGODB_URI` (o es inválida), el server **no arranca**: la validación Zod falla al inicio nombrando la variable faltante.

## Scripts

| Comando           | Qué hace                                                    |
| ----------------- | ----------------------------------------------------------- |
| `npm run dev`     | Dev server SSR (falla al arrancar si el env es inválido)     |
| `npm run check`   | `astro check` — type-check estricto, 0 errores               |
| `npm test`        | Vitest (mongodb-memory-server, **sin red ni Atlas**)         |
| `npm run seed`    | Upsert idempotente de productos por `slug`                   |
| `npm run build`   | Build de producción (adapter node standalone)                |

## Estructura

```
src/
  env.schema.ts          # fuente única de verdad del env (Zod)
  env.ts                 # env validada (import.meta.env / process.env)
  lib/db.ts              # connectDB() con promise-cache por proceso
  lib/fail-fast-env.ts   # integration: valida env al arrancar el dev server
  features/catalog/
    model.ts             # Product schema (slug único, price > 0, stock entero >= 0)
    repository.ts        # findAll / findBySlug / upsertMany
    components/          # ProductCard.astro
  pages/
    index.astro          # listado SSR + estado vacío
    productos/[slug].astro  # detalle o 404
scripts/                 # seed.ts + datos
tests/                   # modelo, repositorio y páginas (Vitest)
```

## Tests

```bash
npm test
```

La suite usa `mongodb-memory-server`: pasa **sin** Atlas y sin red. Los tests nunca marcan `MONGODB_URI` real (vitest.config.ts lo pisa con un placeholder local).
