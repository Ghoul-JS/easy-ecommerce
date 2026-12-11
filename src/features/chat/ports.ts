import type { ChatHistoryMessage } from './schemas';

export interface ChatProductSummary {
  slug: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  image: string;
}

export interface ChatLLMGenerateInput {
  system: string;
  messages: ChatHistoryMessage[];
  model?: string;
}

export interface ChatLLMProvider {
  isConfigured(): boolean;
  generateReply(input: ChatLLMGenerateInput): Promise<string>;
}

export interface ChatCatalogReader {
  listProducts(): Promise<ChatProductSummary[]>;
}

export interface ChatRateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
}

export interface ChatRateLimiter {
  check(clientKey: string): Promise<ChatRateLimitResult>;
}
