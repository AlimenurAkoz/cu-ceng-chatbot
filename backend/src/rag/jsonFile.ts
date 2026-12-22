import { readFileSync, statSync } from "node:fs";

/**
 * Crawl'ın yazdığı bir JSON dosyasını okur ve bellekte tutar.
 * Dosyanın değişme zamanı her okumada kontrol edilir: crawl dosyayı yeniden yazınca sunucu yeniden başlatılmadan
 * yeni veri kullanılır. Dosya yoksa undefined döner (soru normal aramaya gider).
 * Dosya tam yazılırken okunursa (JSON yarım) eldeki eski veri kullanılmaya devam edilir.
 */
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
            return undefined; // dosya yok: crawl hiç çalıştırılmamış
        }
        if (mtime !== this.mtime) {
            try {
                this.data = JSON.parse(readFileSync(this.file, "utf8")) as T;
                this.mtime = mtime;
            } catch {
                // yarım yazılmış dosya: eski veriyle devam, bir sonraki soruda tekrar denenir
            }
        }
        return this.data;
    }

    /** Testler için veriyi elle verir (null: dosya yokmuş gibi, undefined: dosyadan oku) */
    setForTest(data: T | null | undefined): void {
        this.override = data;
    }
}