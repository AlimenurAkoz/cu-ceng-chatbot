import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { config } from "../config.js";

const EXPECTED_DIM = 1024; // qwen3-embedding:0.6b vektör boyutu

// ---------------- Sohbet testi ----------------
console.log("--- Sohbet ---");

const chat = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
});

const chatStart = performance.now();
const reply = await chat.invoke([
    ["system", "Her zaman Türkçe ve tek cümleyle cevap ver."],
    ["human", "Kendini tanıtır mısın?"],
]);
const chatMs = performance.now() - chatStart;

console.log("Cevap:", reply.content);
console.log(`Süre: ${chatMs.toFixed(0)} ms`);
console.log("Token kullanımı:", reply.usage_metadata);
console.log("Yanıt bilgileri:", reply.response_metadata);

// ---------------- Embedding testi ----------------
console.log("\n--- Embedding ---");

const embeddings = new OllamaEmbeddings({
    model: config.embedModel,
    baseUrl: config.ollamaBaseUrl,
});

const embedStart = performance.now();
const queryVector = await embeddings.embedQuery("Bugün hava çok güzel");
const embedMs = performance.now() - embedStart;

console.log("embedQuery uzunluğu:", queryVector.length);
console.log("İlk 5 sayı:", queryVector.slice(0, 5));
console.log(`Süre: ${embedMs.toFixed(0)} ms`);

const docVectors = await embeddings.embedDocuments([
    "Kediler genellikle gündüz uyur.",
    "Kahve sabahları çok iyi gelir.",
]);

console.log("embedDocuments vektör sayısı:", docVectors.length);
console.log("Her vektörün uzunluğu:", docVectors.map((v) => v.length));

// ---------------- Otomatik kontrol ----------------
const allOk =
    queryVector.length === EXPECTED_DIM &&
    docVectors.length === 2 &&
    docVectors.every((v) => v.length === EXPECTED_DIM);

console.log(allOk ? "\n✅ Boyut kontrolleri geçti" : "\n❌ Boyut kontrolü BAŞARISIZ");