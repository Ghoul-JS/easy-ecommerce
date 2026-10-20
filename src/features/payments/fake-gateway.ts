import type {
  PaymentInfo,
  PaymentsGateway,
  PreferenceInput,
  PreferenceResult,
} from './gateway';

/**
 * Gateway en memoria para tests (sin red): el resultado de getPayment se
 * programa por test, createPreference devuelve un init_point ficticio y
 * registra la última preferencia creada para poder asertarla.
 */
export class FakeGateway implements PaymentsGateway {
  lastPreference: PreferenceInput | null = null;
  createPreferenceError: Error | null = null;
  private payments = new Map<string, PaymentInfo>();

  async createPreference(input: PreferenceInput): Promise<PreferenceResult> {
    if (this.createPreferenceError) throw this.createPreferenceError;
    this.lastPreference = input;
    return {
      initPoint: `https://fake.mercadopago.test/checkout/${input.orderId}`,
      preferenceId: `pref-${input.orderId}`,
    };
  }

  async getPayment(id: string): Promise<PaymentInfo> {
    const payment = this.payments.get(id);
    if (!payment) throw new Error(`Pago desconocido: ${id}`);
    return payment;
  }

  /** Programa la respuesta de un pago (los webhooks de test la consumen). */
  seedPayment(id: string, info: PaymentInfo): void {
    this.payments.set(id, info);
  }
}
