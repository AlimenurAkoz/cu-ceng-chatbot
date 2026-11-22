function requireEnv(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`${name} .env dosyasında tanımlı değil veya boş`);
    }
    return value;
}

function requireUrl(name: string): string {
    const value = requireEnv(name);
    try {
        new URL(value);
    } catch {
        throw new Error(`${name} geçerli bir URL değil: "${value}"`);
    }
    return value;
}

export const config = {
    ollamaBaseUrl: requireUrl("OLLAMA_BASE_URL"),
    chatModel: requireEnv("CHAT_MODEL"),
    embedModel: requireEnv("EMBED_MODEL"),
    databaseUrl: requireEnv("DATABASE_URL"),
};