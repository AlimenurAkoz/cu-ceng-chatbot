import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { config } from "../config.js";

export const chatModel = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
});

export const embeddings = new OllamaEmbeddings({
    model: config.embedModel,
    baseUrl: config.ollamaBaseUrl,
});