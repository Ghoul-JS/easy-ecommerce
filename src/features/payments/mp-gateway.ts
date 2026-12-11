import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import { env } from '../../env';
import type {
  PaymentInfo,
  PaymentsGateway,
  PaymentStatus,
  PreferenceInput,
  PreferenceResult,
} from './gateway';

/** Estados de pago de MP que manejamos; todo lo demás se trata como pendiente. */
const MP_STATUS_MAP: Record<string, PaymentStatus> = {
  approved: 'approved',
  rejected: 'rejected',
  cancelled: 'cancelled',
  expired: 'expired',
  pending: 'pending',
  in_process: 'pending',
  authorized: 'pending',
  in_mediation: 'pending',
  charged_back: 'rejected',
};

/**
 * Implementación real contra el SDK oficial de Mercado Pago (Checkout Pro).
 * Se construye con config explícita desde env — cero configuración implícita.
 */
export function createMpGateway(config: {
  accessToken: string;
  appUrl: string;
}): PaymentsGateway {
  const client = new MercadoPagoConfig({ accessToken: config.accessToken });

  return {
    async createPreference(input: PreferenceInput): Promise<PreferenceResult> {
      const preference = new Preference(client);
      const backUrl = `${config.appUrl.replace(/\/$/, '')}/checkout/retorno`;
      const result = await preference.create({
        body: {
          items: input.lines.map((line) => ({
            id: line.slug,
            title: line.name,
            unit_price: line.unitPrice,
            quantity: line.qty,
            picture_url: new URL(line.image, config.appUrl).toString(),
          })),
          external_reference: input.orderId,
          back_urls: { success: backUrl, failure: backUrl, pending: backUrl },
          auto_return: 'approved',
          notification_url: `${config.appUrl.replace(/\/$/, '')}/api/webhooks/mercadopago`,
          statement_descriptor: 'ECOMMERCE-EASY',
          metadata: { orderId: input.orderId },
        },
      });

      // init_point es la URL hosted de pago; id identifica la preferencia.
      return { initPoint: result.init_point ?? result.id!, preferenceId: result.id };
    },

    async getPayment(id: string): Promise<PaymentInfo> {
      const payment = await new Payment(client).get({ id });
      return {
        status: MP_STATUS_MAP[payment.status ?? 'pending'] ?? 'pending',
        orderId: String(payment.external_reference ?? ''),
        paymentId: String(payment.id ?? id),
      };
    },
  };
}

/** Gateway de Mercado Pago para rutas legacy/específicas de MP. */
export function defaultGateway(): PaymentsGateway {
  if (!env.MP_ACCESS_TOKEN) {
    throw new Error('Falta configurar MP_ACCESS_TOKEN en .env');
  }
  return createMpGateway({ accessToken: env.MP_ACCESS_TOKEN, appUrl: env.APP_URL });
}
