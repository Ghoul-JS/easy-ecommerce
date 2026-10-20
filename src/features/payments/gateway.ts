import type { CartLine } from '../cart/model';

/**
 * Abstracción sobre Mercado Pago. El servicio de órdenes depende SOLO de
 * esta interfaz: los tests inyectan el fake y el SDK real vive en mp-gateway.
 */
export type PaymentStatus = 'approved' | 'rejected' | 'cancelled' | 'expired' | 'pending';

export interface PreferenceInput {
  orderId: string;
  lines: CartLine[];
  total: number;
  shipping: number;
}

export interface PreferenceResult {
  initPoint: string;
  preferenceId?: string;
}

/** Estado REAL del pago, consultado en MP — nunca el payload del webhook. */
export interface PaymentInfo {
  status: PaymentStatus;
  orderId: string;
  paymentId: string;
}

export interface PaymentsGateway {
  createPreference(input: PreferenceInput): Promise<PreferenceResult>;
  getPayment(id: string): Promise<PaymentInfo>;
}
