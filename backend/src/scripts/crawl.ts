import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crawlSite } from "../crawler/fetchSite.js";
import { indexDocument, removeSources } from "../crawler/indexer.js";
import { pool } from "../db/pool.js";

const LEGACY_SOURCES = [
    "general-information.pdf",
    "internship-general.pdf",
    "internship-important.pdf",
    "lesson-plan.md",
];

const OUT_DIR = path.resolve("..", "data", "crawled");
const dryRun = process.argv.includes("--dry");

try {
    const { docs, errors } = await crawlSite();
    await mkdir(OUT_DIR, { recursive: true });
    
    for (const doc of docs) {
        await writeFile(path.join(OUT_DIR, `${doc.source.replace("ceng:", "")}.md`), doc.text, "utf8");
    }

    if (dryRun) {
        console.log(`Deneme modu: ${docs.length} sayfa dosyaya yazıldı, veritabanına dokunulmadı.`);
    } else {
        const removed = await removeSources(LEGACY_SOURCES);
        console.log(`Eski kaynaklardan silinen parça: ${removed}`);

        const results: { sayfa: string; parça: number }[] = [];
        for (const doc of docs) {
            try {
                results.push({ sayfa: doc.title, parça: await indexDocument(doc) });
            } catch (err) {
                errors.push(`${doc.url}: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        console.table(results);
    }

    if (errors.length > 0) {
        console.error("Hatalar:\n" + errors.join("\n"));
        process.exitCode = 1;
    }
} finally {
    await pool.end();
}