import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { config } from "../config.js";

const KEEP_ALIVE = "30m";
// Cevap uzunluğu üst sınırı (token)
const MAX_ANSWER_TOKENS = 400;

export const chatModel = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
    keepAlive: KEEP_ALIVE,
    numPredict: MAX_ANSWER_TOKENS,
});

export const embeddings = new OllamaEmbeddings({
    model: config.embedModel,
    baseUrl: config.ollamaBaseUrl,
    keepAlive: KEEP_ALIVE,
});