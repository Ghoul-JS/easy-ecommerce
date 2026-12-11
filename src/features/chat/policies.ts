import { BRAND, getShippingCostCOP, getShippingLabel } from '../../lib/brand';
import { formatCOP } from '../../lib/format';
import type { ChatChip, ChatChipId } from './schemas';

/**
 * Fuente única y editable de políticas comerciales y accesos rápidos (FAQ) de NÓMADE.
 * Los valores dinámicos de envío se resuelven en runtime desde `src/lib/brand.ts`
 * para mantener coherencia absoluta con el carrito, el checkout y el header.
 */
export const STORE_POLICIES = {
  brandName: BRAND.name,
  brandTagline: BRAND.tagline,
  brandDescription: BRAND.description,
  contactEmail: BRAND.email,

  /** Ventana editable para cambios y devoluciones (días corridos desde la compra). */
  returnsDays: 30,

  /** Tiempo de expiración de órdenes pendientes sin pagar (coincide con SWEEP_MAX_AGE_MS). */
  orderExpirationHours: 24,

  shipping: {
    coverage: 'todo el país',
    get costCOP(): number {
      return getShippingCostCOP();
    },
    get formattedCost(): string {
      return formatCOP(getShippingCostCOP());
    },
    get label(): string {
      return getShippingLabel();
    },
    get summary(): string {
      return (
        `Hacemos envío estándar a todo el país con tarifa plana de ${getShippingLabel()}. ` +
        'El costo se calcula y suma automáticamente en tu carrito y al momento de pagar.'
      );
    },
  },

  payments: {
    provider: 'Wompi Colombia',
    methods: [
      'Nequi',
      'Bancolombia',
      'PSE',
      'tarjetas de crédito y débito',
    ] as const,
    get summary(): string {
      return (
        'Procesamos los pagos de forma segura con Wompi Colombia. ' +
        'Podés pagar con Nequi, Bancolombia, PSE y tarjetas de crédito o débito.'
      );
    },
  },

  returns: {
    days: 30,
    condition: 'la prenda sin uso y en buen estado',
    get summary(): string {
      return (
        `Tenés hasta ${this.days} días corridos desde tu compra para gestionar cambios o devoluciones, ` +
        `siempre que ${this.condition}. ` +
        `Escribinos a ${BRAND.email} indicando tu número de orden y te ayudamos paso a paso.`
      );
    },
  },

  orders: {
    trackingPath: '/cuenta/ordenes',
    expirationHours: 24,
    get summary(): string {
      return (
        'El stock se verifica en tiempo real y se reserva apenas iniciás el pago. ' +
        `Si una orden queda pendiente sin pagar, expira automáticamente a las ${this.expirationHours} horas y libera el stock. ` +
        `Podés seguir el estado de tus compras en ${this.trackingPath} iniciando sesión con tu email o Google.`
      );
    },
  },

  contact: {
    email: BRAND.email,
    get summary(): string {
      return (
        `Podés escribirnos directamente a ${BRAND.email} con tu consulta o número de orden ` +
        'y nuestro equipo te responde a la brevedad.'
      );
    },
  },
} as const;

export const FAQ_CHIPS: readonly ChatChip[] = [
  {
    id: 'envios',
    label: 'Envíos y costos',
    question: '¿Cuánto cuesta el envío y a dónde envían?',
  },
  {
    id: 'pagos',
    label: 'Medios de pago',
    question: '¿Qué medios de pago aceptan?',
  },
  {
    id: 'devoluciones',
    label: 'Cambios y devoluciones',
    question: '¿Cómo funcionan los cambios y devoluciones?',
  },
  {
    id: 'productos',
    label: 'Ver catálogo',
    question: '¿Qué productos tienen disponibles ahora?',
  },
  {
    id: 'pedidos',
    label: 'Mis pedidos',
    question: '¿Cómo sigo el estado de mi pedido?',
  },
  {
    id: 'contacto',
    label: 'Contacto',
    question: '¿Cómo puedo contactar a soporte?',
  },
] as const;

const FAQ_CHIP_MAP = new Map<ChatChipId, ChatChip>(
  FAQ_CHIPS.map((chip) => [chip.id, chip]),
);

export function isFaqChipId(value: string): value is ChatChipId {
  return FAQ_CHIP_MAP.has(value as ChatChipId);
}

export function getChipsByIds(ids: readonly ChatChipId[]): ChatChip[] {
  const chips: ChatChip[] = [];
  for (const id of ids) {
    const chip = FAQ_CHIP_MAP.get(id);
    if (chip) chips.push(chip);
  }
  return chips;
}
