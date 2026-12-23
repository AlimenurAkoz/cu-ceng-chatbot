import { readFileSync, statSync } from "node:fs";

// Dosya değiştiyse yeniden okunur: crawl sonrası sunucuyu yeniden başlatmak gerekmez
export class JsonFile<T> {
    private data: T | undefined;
    private mtime = -1;
    private override: T | null | undefined;

    constructor(private readonly file: string) {}

    get(): T | undefined {
        if (this.override !== undefined) return this.override ?? undefined;
        let mtime: number;
        try {
            mtime = statSync(this.file).mtimeMs;
        } catch {
            return undefined; // Dosya yok: crawl hiç çalıştırılmamış
        }
        if (mtime !== this.mtime) {
            try {
                this.data = JSON.parse(readFileSync(this.file, "utf8")) as T;
                this.mtime = mtime;
            } catch {
                // Yarım yazılmış dosya: eski veriyle devam et
            }
        }
        return this.data;
    }

    setForTest(data: T | null | undefined): void {
        this.override = data;
    }
}