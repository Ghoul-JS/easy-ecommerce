import { formatCOP } from './format';

const DEFAULT_SHIPPING_COST_COP = 10_000;

export function getShippingCostCOP(): number {
  const viteEnv = import.meta.env as Record<string, string | undefined> | undefined;
  const raw = process.env.SHIPPING_COST_COP ?? viteEnv?.SHIPPING_COST_COP;
  if (raw === undefined || raw.trim() === '') return DEFAULT_SHIPPING_COST_COP;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_SHIPPING_COST_COP;
}

export function getShippingLabel(): string {
  return `${formatCOP(getShippingCostCOP())} COP`;
}

export function getAnnouncement(): string {
  return `Envío estándar a todo el país · ${getShippingLabel()} · Pagá seguro con Wompi`;
}

export const BRAND = {
  name: 'NÓMADE',
  tagline: 'Básicos urbanos hechos para durar',
  description:
    'Indumentaria urbana esencial de cortes limpios, telas nobles y diseño atemporal pensada para acompañarte todos los días.',
  email: 'hola@nomade.store',
} as const;
