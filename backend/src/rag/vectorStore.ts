import { PGVectorStore } from "@langchain/pgvector";
import { config } from "../config.js";
import { embeddings } from "./models.js";

export const CHUNKS_TABLE = "chunks";

export async function getVectorStore(): Promise<PGVectorStore> {
    return PGVectorStore.initialize(embeddings, {
        postgresConnectionOptions: { connectionString: config.databaseUrl },
        tableName: CHUNKS_TABLE,
        columns: {
            idColumnName: "id",
            vectorColumnName: "embedding",
            contentColumnName: "content",
            metadataColumnName: "metadata",
        },
        distanceStrategy: "cosine",
    });
}