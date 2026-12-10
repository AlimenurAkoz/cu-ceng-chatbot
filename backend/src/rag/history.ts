export interface ChatTurn {
    role: "user" | "assistant";
    content: string;
}

export const MAX_HISTORY_TURNS = 6;
export const MAX_TURN_LENGTH = 1000;

export type HistoryResult =
    | { ok: true; turns: ChatTurn[] }
    | { ok: false; error: string };

export function parseHistory(value: unknown): HistoryResult {
    if (value === undefined) return { ok: true, turns: [] };
    if (!Array.isArray(value)) return { ok: false, error: "Geçmiş bir dizi olmalıdır!" };
    if (value.length > MAX_HISTORY_TURNS) {
        return { ok: false, error: `Geçmiş en fazla ${MAX_HISTORY_TURNS} mesaj içerebilir!` };
    }

    const turns: ChatTurn[] = [];
    for (const item of value) {
        if (typeof item !== "object" || item === null) {
            return { ok: false, error: "Geçmişteki her öğe bir nesne olmalıdır!" };
        }
        const { role, content } = item as Record<string, unknown>;
        if (role !== "user" && role !== "assistant") {
            return { ok: false, error: "Geçmişteki rol 'user' veya 'assistant' olmalıdır!" };
        }
        if (typeof content !== "string" || content.trim().length === 0) {
            return { ok: false, error: "Geçmişteki içerik boş olmayan bir metin olmalıdır!" };
        }
        if (content.length > MAX_TURN_LENGTH) {
            return { ok: false, error: `Geçmişteki her mesaj en fazla ${MAX_TURN_LENGTH} karakter olabilir!` };
        }
        turns.push({ role, content: content.trim() });
    }
    return { ok: true, turns };
}