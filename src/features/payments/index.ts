import { env } from '../../env';
import type { PaymentsGateway } from './gateway';
import { createMpGateway } from './mp-gateway';
import { createWompiGateway } from './wompi-gateway';

/**
 * Factory del proveedor de pagos activo según `PAYMENT_PROVIDER`.
 * Valida las credenciales requeridas de forma lazy para que el servidor dev
 * arranque incluso antes de pegar las llaves en `.env`.
 */
export function getDefaultGateway(): PaymentsGateway {
  if (env.PAYMENT_PROVIDER === 'mercadopago') {
    if (!env.MP_ACCESS_TOKEN) {
      throw new Error('Falta configurar MP_ACCESS_TOKEN en .env');
    }
    return createMpGateway({
      accessToken: env.MP_ACCESS_TOKEN,
      appUrl: env.APP_URL,
    });
  }

  if (
    !env.WOMPI_PUBLIC_KEY ||
    !env.WOMPI_PRIVATE_KEY ||
    !env.WOMPI_INTEGRITY_SECRET
  ) {
    throw new Error(
      'Faltan configurar WOMPI_PUBLIC_KEY, WOMPI_PRIVATE_KEY o WOMPI_INTEGRITY_SECRET en .env',
    );
  }

  return createWompiGateway({
    publicKey: env.WOMPI_PUBLIC_KEY,
    privateKey: env.WOMPI_PRIVATE_KEY,
    integritySecret: env.WOMPI_INTEGRITY_SECRET,
    appUrl: env.APP_URL,
    wompiEnv: env.WOMPI_ENV,
  });
}
