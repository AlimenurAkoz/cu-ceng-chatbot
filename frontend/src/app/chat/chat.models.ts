export interface Source {
  source: string;
  title?: string | undefined;
  page?: number | undefined;
  distance: number;
}

export interface ChatResponse {
  answer: string;
  notFound?: boolean | undefined;
  sources: Source[];
  searchMs: number;
  answerMs: number;
  inputTokens?: number | undefined;
  rewrittenQuestion?: string | undefined;
  rewriteMs?: number | undefined;
}

export type Role = 'user' | 'assistant';

export interface HistoryTurn {
  role: Role;
  content: string;
}

export interface ShownSource extends Source {
  n: number | undefined;
}

export interface ChatMessage {
  id: number;
  role: Role;
  text: string;
  sources?: ShownSource[] | undefined;
  isError?: boolean | undefined;
  searchedQuestion?: string | undefined;
  retryOf?: string | undefined;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export const MAX_QUESTION_LENGTH = 500;
export const MAX_HISTORY_TURNS = 6;
export const MAX_HISTORY_CONTENT = 1000;