# NÓMADE — Easy Ecommerce

Tienda online full-stack construida con **Astro 7 SSR**, **TypeScript estricto**, **Tailwind CSS v4**, **MongoDB Atlas (Mongoose)** y **Upstash Redis** para sesiones en producción sobre **Vercel**.

Diseñada con foco en fundamentos sólidos: arquitectura limpia orientada a features, validación estricta de entorno con Zod, reserva atómica de stock contra sobreventa, webhooks verificados con firma criptográfica y puertos hexagonales intercambiables para pasarelas de pago y almacenamiento de imágenes.

---

## Stack tecnológico

| Capa | Tecnología | Uso principal |
| --- | --- | --- |
| **Framework SSR** | Astro 7 (`output: 'server'`) + `@astrojs/vercel` | Renderizado en servidor, API routes, middleware y sesiones nativas |
| **Estilos** | Tailwind CSS v4 (`@tailwindcss/vite`) | Diseño editorial responsive sin configuración legacy |
| **Lenguaje** | TypeScript (strict) | Tipado extremo a extremo validado con `astro check` |
| **Base de datos** | MongoDB Atlas + Mongoose 9 | Catálogo, usuarios y órdenes con índices y operaciones atómicas |
| **Sesiones** | Upstash Redis (`@upstash/redis`) / `fsLite` | Sesiones persistentes en serverless (Vercel) y cero-config en dev local |
| **Validación** | Zod 4 | Contratos de API, formularios y fail-fast de variables de entorno |
| **Pagos** | Wompi (Colombia, default) · Mercado Pago (opcional) | Checkout hospedado, webhooks firmados y verificación SSR |
| **Testing** | Vitest 5 + `mongodb-memory-server` + `astro/container` | Tests unitarios, de integración y render SSR sin red ni Atlas |

---

## Arquitectura

El proyecto sigue **Screaming Architecture** (organizado por dominio de negocio bajo `src/features/`) combinado con **Puertos y Adaptadores (Arquitectura Hexagonal)** para aislar la infraestructura externa:

- **Puerto `PaymentsGateway`** (`src/features/payments/gateway.ts`): el servicio de órdenes depende exclusivamente de esta interfaz (`createPreference`, `getPayment`). Las implementaciones concretas viven en `wompi-gateway.ts` (por defecto), `mp-gateway.ts` (alternativa) y `fake-gateway.ts` (tests). El proveedor activo se resuelve vía `PAYMENT_PROVIDER`.
- **Puerto `MediaStorage`** (`src/features/media/storage.ts`): abstrae el listado, guardado y lectura de imágenes del catálogo (`list`, `save`, `readUpload`). Hoy incluye el adaptador local `createLocalMediaStorage` (con validación real de *magic bytes* y protección contra *path traversal*), listo para sustituirse por Cloudinary, S3 o Vercel Blob sin tocar las rutas ni la UI.
- **Conexión DB resiliente** (`src/lib/db.ts`): caché de promesa única por proceso con `serverSelectionTimeoutMS: 10_000` y limpieza automática ante errores para evitar envenenar instancias serverless calientes.
- **Sesiones híbridas** (`astro.config.ts`, `src/lib/upstash-session-driver.ts`): usa nuestro driver custom de Upstash Redis automáticamente en Vercel (o cuando están definidas `UPSTASH_REDIS_REST_*` o `KV_REST_API_*`, resolviendo las credenciales de forma perezosa solo en runtime) y cae a `sessionDrivers.fsLite` en desarrollo local sin necesidad de levantar Redis.

### Estructura del repositorio

```text
.
├── astro.config.ts               # Adapter Vercel + sesiones Upstash/fsLite + Tailwind v4
├── scripts/
│   ├── seed.ts                   # Seed idempotente de catálogo y usuario admin opcional
│   └── seed-data.ts              # Productos iniciales de NÓMADE
├── src/
│   ├── env.schema.ts             # Esquema Zod único de variables de entorno
│   ├── env.ts                    # Acceso tipado al entorno (Vite + Node)
│   ├── middleware.ts             # Hidrata locals.user y locals.cartCount desde sesión
│   ├── components/               # Header, Footer, Icon
│   ├── layouts/                  # Layout base
│   ├── lib/                      # db.ts, fail-fast-env.ts, brand.ts, format.ts, mongo-errors.ts
│   ├── styles/                   # global.css (Tailwind v4)
│   ├── features/
│   │   ├── auth/                 # Modelo User, scrypt password hashing, guards, service/repo
│   │   ├── cart/                 # Modelo y lógica del carrito hidratado desde catálogo
│   │   ├── catalog/              # Product model, stock atómico, CRUD repo, schemas, UI
│   │   ├── media/                # Puerto MediaStorage, validación magic-bytes, ImagePickerModal
│   │   ├── orders/               # Order model, máquina de estados, sweep 24h, checkout service
│   │   └── payments/             # Puerto PaymentsGateway, Wompi, Mercado Pago, firmas, fake
│   └── pages/
│       ├── index.astro           # Catálogo SSR
│       ├── productos/[slug].astro# Detalle de producto o 404
│       ├── login.astro           # Inicio de sesión
│       ├── registro.astro        # Registro de clientes
│       ├── carrito.astro         # Carrito autenticado y disparador de checkout
│       ├── checkout/retorno.astro# Retorno de pasarela con verificación SSR del pago
│       ├── cuenta.astro          # Perfil de cuenta
│       ├── cuenta/ordenes.astro  # Historial de órdenes del usuario
│       ├── admin/                # Panel admin y CRUD de productos
│       └── api/
│           ├── auth/             # login, logout, register
│           ├── carrito.ts        # Mutaciones del carrito en sesión
│           ├── checkout.ts       # Creación de orden + reserva de stock + redirect pasarela
│           ├── admin/            # productos ([slug], index) e imagenes (list/upload)
│           ├── uploads/[filename].ts # Entrega segura de imágenes subidas
│           └── webhooks/         # wompi.ts y mercadopago.ts
└── tests/                        # Suite Vitest (modelos, servicios, páginas, webhooks, media, db)
```

---

## Funcionalidades principales

- **Catálogo SSR**: listado y detalle de productos renderizados en servidor (`/`, `/productos/[slug]`), formato de moneda COP, control de disponibilidad y página 404 dedicada.
- **Autenticación, roles y sesiones**: registro/login/logout con hashing seguro de contraseñas (`scrypt` con salt aleatorio), roles `customer` y `admin`, guards en rutas/APIs y sesiones HTTP-only con TTL de 7 días.
- **Panel Admin y gestor de imágenes**:
  - CRUD completo de productos (`/admin/productos`) con validación Zod y slugs únicos.
  - Modal **Image Picker** (`ImagePickerModal.astro`) que combina imágenes estáticas (`/img/`) y subidas (`/api/uploads/`), con validación por **magic bytes** (solo JPG, PNG y WebP reales hasta 5 MB; SVG bloqueado por seguridad XSS) y saneamiento de nombres de archivo.
- **Carrito, reserva atómica de stock y órdenes**:
  - Precios y envío (`SHIPPING_COST_COP`) siempre recalculados en servidor — nunca confiando en el cliente.
  - **Reserva atómica condicional de stock** al iniciar checkout para evitar sobreventa bajo concurrencia, con rollback automático si falla la creación de orden o preferencia.
  - **Lazy Sweep de 24 horas**: cada checkout expira de forma idempotente órdenes `pending` con más de 24 h y devuelve el stock reservado sin necesitar cron externo.
  - **Máquina de estados de órdenes**: `pending` → `paid` | `rejected` | `cancelled` | `expired`, con transiciones condicionales atómicas (el stock jamás se restaura dos veces).
- **Pagos con Wompi Colombia (y soporte opcional para Mercado Pago)**:
  - Generación de checkout con firma de integridad SHA-256 (`WOMPI_INTEGRITY_SECRET`).
  - Endpoint de webhooks (`/api/webhooks/wompi`) con verificación de checksum (`WOMPI_EVENTS_SECRET`) y consulta server-to-server del estado real de la transacción.
  - Página de retorno (`/checkout/retorno`) que verifica el estado real contra la API de la pasarela en SSR (útil incluso en local sin túnel de webhooks).

---

## Variables de entorno

Copiá `.env.example` a `.env` para trabajar en local. La validación con Zod (`src/env.schema.ts`) falla al arrancar si falta una variable obligatoria o tiene formato inválido.

| Variable | Requerida | Default | Descripción |
| --- | --- | --- | --- |
| `MONGODB_URI` | Sí | — | Connection string de MongoDB Atlas o instancia MongoDB 6+ |
| `UPSTASH_REDIS_REST_URL` / `KV_REST_API_URL` | Solo en Vercel | — | URL REST de Upstash Redis para sesiones (Vercel Marketplace inyecta `KV_REST_API_URL`; ambos prefijos se soportan automáticamente; en dev local usa `fsLite`) |
| `UPSTASH_REDIS_REST_TOKEN` / `KV_REST_API_TOKEN` | Solo en Vercel | — | Token REST de Upstash Redis para sesiones (Vercel Marketplace inyecta `KV_REST_API_TOKEN`; ambos prefijos se soportan automáticamente) |
| `ADMIN_EMAIL` | Opcional (`seed`) | — | Email del usuario administrador a crear/promover en `npm run seed` |
| `ADMIN_PASSWORD` | Opcional (`seed`) | — | Contraseña del admin (mínimo 8 caracteres) |
| `PAYMENT_PROVIDER` | No | `wompi` | Pasarela activa: `wompi` o `mercadopago` |
| `WOMPI_PUBLIC_KEY` | Sí (checkout Wompi) | — | Llave pública de Wompi (`pub_test_...` o `pub_prod_...`) |
| `WOMPI_PRIVATE_KEY` | Sí (checkout Wompi) | — | Llave privada de Wompi (`prv_test_...` o `prv_prod_...`) |
| `WOMPI_INTEGRITY_SECRET` | Sí (checkout Wompi) | — | Secreto de integridad para firmar el monto/referencia del checkout |
| `WOMPI_EVENTS_SECRET` | Recomendada en prod | — | Secreto de eventos para validar firma de webhooks de Wompi |
| `WOMPI_ENV` | No | Auto | Fuerza `sandbox` o `production` (se autodetecta según `WOMPI_PUBLIC_KEY`) |
| `MP_ACCESS_TOKEN` | Solo si `mercadopago` | — | Access Token privado de Mercado Pago |
| `MP_WEBHOOK_SECRET` | Opcional (MP) | — | Secreto HMAC para validar webhooks de Mercado Pago |
| `SHIPPING_COST_COP` | No | `10000` | Costo fijo de envío en COP (entero >= 0, aplicado solo en servidor) |
| `APP_URL` | No | `http://localhost:4321` | URL pública base usada para `redirect_url` y callbacks de la pasarela |

---

## Desarrollo local

### Requisitos

- **Node.js >= 22.12.0** (definido en `package.json#engines`)
- Una base **MongoDB** (recomendado: [MongoDB Atlas Free Tier](https://www.mongodb.com/atlas) o MongoDB 6+ local)
- Cuenta sandbox de [Wompi Comercios](https://comercios.wompi.co/) (opcional para probar el flujo completo de pago)

### Instalación y arranque

```bash
# 1. Instalar dependencias
npm install

# 2. Crear archivo de entorno y completar MONGODB_URI (+ llaves de Wompi / admin si deseás)
cp .env.example .env

# 3. Poblar el catálogo inicial (idempotente; también crea el admin si definís ADMIN_EMAIL y ADMIN_PASSWORD)
npm run seed

# 4. Levantar el servidor SSR en modo desarrollo
npm run dev
```

También podés iniciar el servidor en segundo plano con el CLI de Astro:

```bash
npx astro dev --background
npx astro dev status
npx astro dev logs
npx astro dev stop
```

La app quedará disponible en `http://localhost:4321`.

### Probar pagos con Wompi Sandbox en local

1. **Redirección local con `lvh.me`**: Wompi suele rechazar `http://localhost:4321` como `redirect-url`. Configurá en tu `.env`:
   ```env
   APP_URL=http://lvh.me:4321
   ```
   `lvh.me` resuelve a `127.0.0.1` sin editar `/etc/hosts` y permite que Wompi redirija de vuelta a `/checkout/retorno`, donde la página verifica el pago vía API sin necesitar un túnel de webhooks.
2. **Números de prueba de Nequi en Wompi Sandbox**:
   - `3991111111` → Transacción **APROBADA** (`paid`)
   - `3992222222` → Transacción **RECHAZADA** (`rejected`, restaura stock)

---

## Scripts y testing

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor Astro SSR en desarrollo (valida `.env` al arrancar) |
| `npm run check` | Ejecuta `astro check` — verificación estricta de TypeScript y templates `.astro` |
| `npm test` | Ejecuta toda la suite Vitest (usa `mongodb-memory-server`, sin red ni Atlas) |
| `npm run seed` | Upsert idempotente de productos por `slug` y usuario admin opcional |
| `npm run build` | Genera el build de producción con el adaptador `@astrojs/vercel` |
| `npm run preview` | Previsualiza un build local |

```bash
# Verificación de tipos
ASTRO_TELEMETRY_DISABLED=1 npm run check

# Suite completa de tests (sin acceso a red ni a tu base de Atlas)
npm test
```

Los tests sobrescriben `MONGODB_URI` y las credenciales de pasarela desde `vitest.config.ts`, por lo que nunca tocan tu `.env` real ni realizan llamadas de red.

---

## Despliegue en producción (Vercel + Upstash Redis)

### 1. Conectar el repositorio en Vercel

1. Importá el repositorio en [Vercel](https://vercel.com/new). Vercel detectará Astro automáticamente y usará `@astrojs/vercel`.
2. Configurá la versión de Node.js en **22.x** (o superior) en *Project Settings → Build and Deployment*.

### 2. Provisionar Upstash Redis para sesiones

1. En el dashboard de tu proyecto en Vercel, abrí la pestaña **Storage** (o **Integrations / Marketplace**) y agregá **Upstash Redis**.
2. Al vincular la base al proyecto vía Vercel Marketplace, Vercel inyectará automáticamente `KV_REST_API_URL` y `KV_REST_API_TOKEN` (también se soportan `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` si configurás Upstash manualmente).
3. `astro.config.ts` detecta `process.env.VERCEL` (o cualquiera de los dos pares de credenciales) y activa `src/lib/upstash-session-driver.ts` (`{ base: 'session', ttl: 604800 }`), resolviendo las credenciales en runtime sin incluir ningún secreto en el bundle compilado.

### 3. Configurar MongoDB Atlas Network Access

1. En **MongoDB Atlas → Network Access**, permití el acceso desde las funciones serverless de Vercel (por ejemplo `0.0.0.0/0` en el tier gratuito/serverless, o IP allowlisting dedicado si usás Vercel Static IPs).
2. Asegurate de usar un usuario de base de datos con permisos mínimos sobre la base del ecommerce (`readWrite`) y cargá la URI en la variable `MONGODB_URI` de Vercel.

### 4. Variables de entorno y Webhook de Wompi

Configurá en **Vercel → Settings → Environment Variables** (Production):

- `MONGODB_URI`
- `PAYMENT_PROVIDER=wompi`
- `WOMPI_PUBLIC_KEY`, `WOMPI_PRIVATE_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`
- `SHIPPING_COST_COP` (opcional, default `10000`)
- `APP_URL=https://tu-dominio.vercel.app` (sin barra final)

Luego, en el panel de [Wompi Comercios](https://comercios.wompi.co/) → **Desarrolladores → Eventos (Webhooks)**, registrá la URL:

```text
https://tu-dominio.vercel.app/api/webhooks/wompi
```

Para inicializar el catálogo y el admin en producción, ejecutá `npm run seed` apuntando temporalmente a la base de Atlas de producción (o desde un entorno seguro con las variables correspondientes).

### Nota técnica sobre subida de imágenes en `/admin` en Vercel

> Las funciones serverless de Vercel ejecutan sobre un **sistema de archivos de solo lectura** (salvo `/tmp`, que es efímero entre invocaciones).
>
> El adaptador por defecto `createLocalMediaStorage` (`src/features/media/storage.ts`) guarda las imágenes subidas desde `/admin` en el directorio local `./uploads/`. Esto funciona perfectamente en desarrollo local o en un VPS con disco persistente, pero **en Vercel las subidas al disco fallarán o no persistirán**.
>
> Las imágenes estáticas ya incluidas en `public/img/` sí se sirven normalmente en producción. Para habilitar subidas persistentes desde `/admin` en Vercel, implementá la interfaz `MediaStorage` (`list`, `save`, `readUpload`) con **Cloudinary** o **Vercel Blob** y reemplazá `defaultMediaStorage` en `src/features/media/storage.ts` sin modificar el resto de la aplicación.
