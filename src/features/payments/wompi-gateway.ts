import { createHash } from 'node:crypto';
import type {
  PaymentInfo,
  PaymentsGateway,
  PaymentStatus,
  PreferenceInput,
  PreferenceResult,
} from './gateway';

export type WompiEnv = 'sandbox' | 'production';

export interface WompiIntegrityInput {
  reference: string;
  amountInCents: number;
  currency: string;
  expirationTime?: string;
  integritySecret: string;
}

export interface WompiGatewayConfig {
  publicKey: string;
  privateKey: string;
  integritySecret: string;
  appUrl: string;
  wompiEnv?: WompiEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

const WOMPI_CHECKOUT_URL = 'https://checkout.wompi.co/p/';
const WOMPI_EXPIRATION_MS = 24 * 60 * 60 * 1000;

/**
 * AWS WAF / CloudFront en `checkout.wompi.co` bloquea con 403 cualquier
 * query param `redirect-url` que apunte a `localhost`, `127.0.0.1` o `::1`
 * (protección anti-SSRF). En esos casos omitimos `redirect-url`.
 */
function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const normalized = new URL(rawUrl).hostname.toLowerCase();
    return (
      normalized === 'localhost' ||
      normalized === '127.0.0.1' ||
      normalized === '::1' ||
      normalized === '[::1]' ||
      normalized.endsWith('.localhost')
    );
  } catch {
    return false;
  }
}

/** Estados de transacción de Wompi; cualquier otro valor se trata como pendiente. */
const WOMPI_STATUS_MAP: Record<string, PaymentStatus> = {
  APPROVED: 'approved',
  DECLINED: 'rejected',
  ERROR: 'rejected',
  VOIDED: 'cancelled',
  PENDING: 'pending',
};

/**
 * Firma de integridad SHA-256 según la spec de Wompi Web Checkout:
 * `${reference}${amountInCents}${currency}${expirationTime ?? ''}${integritySecret}`
 * sin separadores entre campos.
 */
export function buildWompiIntegritySignature(input: WompiIntegrityInput): string {
  const raw = `${input.reference}${input.amountInCents}${input.currency}${input.expirationTime ?? ''}${input.integritySecret}`;
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/**
 * Resuelve la URL base de la API de Wompi.
 * Usa `wompiEnv` explícito si se provee; de lo contrario infiere producción
 * cuando la llave pública comienza con `pub_prod_`, o sandbox por defecto.
 */
export function resolveWompiApiBase(publicKey: string, wompiEnv?: WompiEnv): string {
  if (wompiEnv === 'production' || (!wompiEnv && publicKey.startsWith('pub_prod_'))) {
    return 'https://production.wompi.co/v1';
  }
  return 'https://sandbox.wompi.co/v1';
}

/**
 * Adaptador de Wompi (Colombia) sobre el puerto `PaymentsGateway`.
 * Cero dependencias externas: usa `node:crypto` + `fetch` (inyectable en tests).
 */
export function createWompiGateway(config: WompiGatewayConfig): PaymentsGateway {
  const apiBase = resolveWompiApiBase(config.publicKey, config.wompiEnv);
  const fetchFn = config.fetchImpl ?? fetch;

  return {
    async createPreference(input: PreferenceInput): Promise<PreferenceResult> {
      const amountInCents = Math.round(input.total * 100);
      const currency = 'COP';
      const expirationTime = new Date(
        (config.now?.() ?? Date.now()) + WOMPI_EXPIRATION_MS,
      ).toISOString();

      const signature = buildWompiIntegritySignature({
        reference: input.orderId,
        amountInCents,
        currency,
        expirationTime,
        integritySecret: config.integritySecret,
      });

      const url = new URL(WOMPI_CHECKOUT_URL);
      url.searchParams.set('public-key', config.publicKey);
      url.searchParams.set('currency', currency);
      url.searchParams.set('amount-in-cents', String(amountInCents));
      url.searchParams.set('reference', input.orderId);
      url.searchParams.set('signature:integrity', signature);
      url.searchParams.set('expiration-time', expirationTime);
      if (!isLoopbackUrl(config.appUrl)) {
        const redirectUrl = `${config.appUrl.replace(/\/+$/, '')}/checkout/retorno`;
        url.searchParams.set('redirect-url', redirectUrl);
      }

      return {
        initPoint: url.toString(),
        preferenceId: input.orderId,
      };
    },

    async getPayment(id: string): Promise<PaymentInfo> {
      const response = await fetchFn(
        `${apiBase}/transactions/${encodeURIComponent(id)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.privateKey}`,
            Accept: 'application/json',
          },
        },
      );

      if (!response.ok) {
        throw new Error(
          `Wompi devolvió HTTP ${response.status} al consultar la transacción ${id}`,
        );
      }

      const json = (await response.json()) as {
        data?: { id?: unknown; reference?: unknown; status?: unknown };
      };
      const data = json?.data;
      if (!data || typeof data !== 'object') {
        throw new Error(`Respuesta inválida de Wompi para la transacción ${id}`);
      }

      const rawStatus =
        typeof data.status === 'string' ? data.status.toUpperCase() : 'PENDING';
      const status: PaymentStatus = WOMPI_STATUS_MAP[rawStatus] ?? 'pending';

      return {
        status,
        orderId: String(data.reference ?? ''),
        paymentId: String(data.id ?? id),
      };
    },
  };
}
