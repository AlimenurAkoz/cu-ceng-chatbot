import { readdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { loadPdf, loadText } from "../ingest/loaders.js";
import { splitter } from "../ingest/splitter.js";
import { getVectorStore } from "../rag/vectorStore.js";

const RAW_DIR = resolve(import.meta.dirname, "../../../data/raw");
const SUPPORTED = [".pdf", ".md", ".txt"];

const files = (await readdir(RAW_DIR)).filter(
    (f) => SUPPORTED.includes(extname(f).toLowerCase()) && f !== "exam-regulations.pdf", // yönetmelik crawl ile indeksleniyor
);

if (files.length === 0) {
    console.error(`Desteklenen dosya bulunamadı: ${RAW_DIR}`);
    process.exit(1);
}

const store = await getVectorStore();
let totalChunks = 0;

try {
    for (const file of files) {
        const start = performance.now();
        const path = join(RAW_DIR, file);
        const docs =
            extname(file).toLowerCase() === ".pdf"
                ? await loadPdf(path)
                : await loadText(path);
        const charCount = docs.reduce((sum, d) => sum + d.pageContent.length, 0);

        if (charCount < 200) {
            console.warn(`${file}: metin çıkmadı, atlandı`);
            continue;
        }

        const chunks = await splitter.splitDocuments(docs);
        await store.delete({ filter: { source: file } });
        await store.addDocuments(chunks);

        totalChunks += chunks.length;
        const sec = ((performance.now() - start) / 1000).toFixed(1);
        console.log(`${file}: ${chunks.length} parça, ${sec} sn`);
    }
} finally {
    await store.end();
}

console.log(`\nToplam: ${files.length} dosya, ${totalChunks} parça`);