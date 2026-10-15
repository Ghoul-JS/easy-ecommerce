import { z } from 'zod';

/**
 * Reglas del formulario admin — espejo del schema de Mongoose:
 * slug único (lo valida la DB), price > 0, stock entero ≥ 0.
 * Los números llegan como strings desde FormData → z.coerce.
 */
export const productInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  price: z.coerce.number().positive(),
  stock: z.coerce.number().int().nonnegative(),
  image: z.string().trim().min(1),
});

const FIELD_MESSAGES: Record<string, string> = {
  slug: 'Slug inválido: solo letras, números y guiones (ej. gorra-bordada)',
  name: 'El nombre no puede estar vacío',
  description: 'La descripción no puede estar vacía',
  price: 'El precio debe ser un número mayor a 0',
  stock: 'El stock debe ser un entero mayor o igual a 0',
  image: 'La imagen (ruta) no puede estar vacía',
};

export function productFormError(issues: z.core.$ZodIssue[]): string {
  const first = issues.find((issue) => typeof issue.path[0] === 'string');
  const field = first ? String(first.path[0]) : '';
  return FIELD_MESSAGES[field] ?? 'Revisá los campos del formulario';
}
