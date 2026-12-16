import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { pool } from "../db/pool.js";
import { embeddings } from "../rag/models.js";
import { CHUNKS_TABLE } from "../rag/vectorStore.js";
import type { CrawledDoc } from "./fetchSite.js";

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1500, chunkOverlap: 300 });

export async function indexDocument(doc: CrawledDoc): Promise<number> {
    const pieces = await splitter.splitText(doc.text);
    const texts = pieces.map((p) => (p.startsWith("# ") ? p : `${doc.title}\n\n${p}`));

    const vectors = await embeddings.embedDocuments(texts);
    const metadata = JSON.stringify({ source: doc.url, title: doc.title });

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query(`DELETE FROM ${CHUNKS_TABLE} WHERE metadata->>'source' = $1`, [doc.url]);
        for (const [i, text] of texts.entries()) {
            const vector = vectors[i];
            if (!vector) throw new Error(`${doc.url}: ${i}. parçanın vektörü yok`);
            await client.query(
                `INSERT INTO ${CHUNKS_TABLE} (id, embedding, content, metadata)
                 VALUES (gen_random_uuid(), $1::vector, $2, $3::jsonb)`,
                [JSON.stringify(vector), text, metadata],
            );
        }
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
    return texts.length;
}

export async function removeSources(sources: string[]): Promise<number> {
    const result = await pool.query(
        `DELETE FROM ${CHUNKS_TABLE} WHERE metadata->>'source' = ANY($1::text[])`,
        [sources],
    );
    return result.rowCount ?? 0;
}

export async function removeSourcePrefix(prefix: string): Promise<number> {
    const result = await pool.query(
        `DELETE FROM ${CHUNKS_TABLE} WHERE starts_with(metadata->>'source', $1)`,
        [prefix],
    );
    return result.rowCount ?? 0;
}