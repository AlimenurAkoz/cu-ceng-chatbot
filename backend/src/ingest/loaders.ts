import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { Document } from "@langchain/core/documents";
import { PDFParse } from "pdf-parse";

function cleanText(text: string): string {
    return text
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/-\n(?=\p{Ll})/gu, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

export async function loadPdf(filePath: string): Promise<Document[]> {
    const data = await readFile(filePath);
    const parser = new PDFParse({ data });
    try {
        const result = await parser.getText();
        const source = basename(filePath);
        return result.pages
            .map(
                 (p) =>
                    new Document({
                        pageContent: cleanText(p.text),
                        metadata: { source, page: p.num },
                    }),
            )
            .filter((d) => d.pageContent.length > 0);
    } finally {
        await parser.destroy();
    }
}

export async function loadText(filePath: string): Promise<Document[]> {
    const text = cleanText(await readFile(filePath, "utf8"));
    if (!text) return [];
    return [
        new Document({
            pageContent: text,
            metadata: { source: basename(filePath) },
        }),
    ];
}