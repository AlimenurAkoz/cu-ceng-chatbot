import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { config } from "../config.js";

const KEEP_ALIVE = "30m";
export const chatModel = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
    keepAlive: KEEP_ALIVE,
});

export const embeddings = new OllamaEmbeddings({
    model: config.embedModel,
    baseUrl: config.ollamaBaseUrl,
    keepAlive: KEEP_ALIVE,
});