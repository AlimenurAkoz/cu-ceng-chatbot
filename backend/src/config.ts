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

function requirePort(name: string): number {
    const text = requireEnv(name);
    const port = Number(text);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`${name} geçersiz port: "${text}"`);
    }
    return port;
}

export const config = {
    ollamaBaseUrl: requireUrl("OLLAMA_BASE_URL"),
    chatModel: requireEnv("CHAT_MODEL"),
    embedModel: requireEnv("EMBED_MODEL"),
    databaseUrl: requireEnv("DATABASE_URL"),
    port: requirePort("PORT"),
    corsOrigin: requireUrl("CORS_ORIGIN"),
};