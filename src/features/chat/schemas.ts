import { z } from 'zod';

export type ChatChipId =
  | 'envios'
  | 'pagos'
  | 'devoluciones'
  | 'productos'
  | 'pedidos'
  | 'contacto';

export interface ChatChip {
  id: ChatChipId;
  label: string;
  question: string;
}

export interface ChatProductCard {
  slug: string;
  name: string;
  price: number;
  formattedPrice: string;
  stock: number;
  inStock: boolean;
  image: string;
  url: string;
}

export type ChatReplySource = 'faq' | 'catalog' | 'llm' | 'fallback';

export interface ChatResponse {
  answer: string;
  source: ChatReplySource;
  products: ChatProductCard[];
  suggestedChips: ChatChip[];
  rateLimited?: boolean;
}

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

export const chatHistoryMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(600),
});

export type ChatHistoryMessage = z.infer<typeof chatHistoryMessageSchema>;

export const chatRequestSchema = z
  .object({
    chipId: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).max(40).optional(),
    ),
    message: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).max(500).optional(),
    ),
    history: z.array(chatHistoryMessageSchema).max(6).optional().default([]),
  })
  .refine((data) => Boolean(data.chipId || data.message), {
    message: 'Enviá un mensaje o elegí una opción.',
  });

export type ChatRequest = z.infer<typeof chatRequestSchema>;
