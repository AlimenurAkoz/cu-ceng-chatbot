function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`${name} .env dosyasında tanımlı değil`);
    }
    return value;

}

export const config = {
    geminiApiKey: requireEnv("GEMINI_API_KEY"),
    chatModel: requireEnv("CHAT_MODEL"),
    embedModel: requireEnv("EMBED_MODEL")
};