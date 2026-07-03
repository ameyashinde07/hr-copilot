export interface RetrievedChunk {
  id: number;
  documentSlug: string;
  documentTitle: string;
  category: string;
  content: string;
  score: number;
}

export interface Citation {
  slug: string;
  title: string;
}

export interface ChatRequestBody {
  conversationId?: string;
  employeeCode?: string;
  message: string;
}

export type SseEvent =
  | { type: 'conversation'; conversationId: string }
  | { type: 'tool'; name: string; label: string }
  | { type: 'token'; value: string }
  | { type: 'citations'; citations: Citation[] }
  | { type: 'done'; messageId: number }
  | { type: 'error'; message: string };
