export interface Source {
    source: string;
    page?: number | undefined;
    distance: number;
}

export interface ChatResponse {
    answer: string;
    sources: Source[];
    searchMs: number;
    answerMs: number;
    inputTokens?: number | undefined;
}

export type Role = 'user' | 'assistant';
export interface ChatMessage {
    id: number;
    role: Role;
    text: string;
    sources?: Source[] | undefined;
    isError?: boolean | undefined;
}

export const MAX_QUESTION_LENGTH = 500;