import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crawlSite } from "../crawler/fetchSite.js";

const OUT_DIR = path.resolve("data", "crawled");

const { docs, errors } = await crawlSite();
await mkdir(OUT_DIR, { recursive: true });

for (const doc of docs) {
    const fileName = `${doc.source.replace("ceng:", "")}.md`;
    const header = `<!-- kaynak: ${doc.url} -->\n<!-- dosyalar: ${doc.files.join(", ") || "yok"} -->\n\n`;
    await writeFile(path.join(OUT_DIR, fileName), header + doc.text, "utf8");
}

console.table(
    docs.map((d) => ({ kaynak: d.source, karakter: d.text.length, dosya: d.files.length })),
);
console.log(`Yazılan klasör: ${OUT_DIR}`);

if (errors.length > 0) {
    console.error("Hatalar:\n" + errors.join("\n"));
    process.exitCode = 1;
}