import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crawlBologna } from "../crawler/fetchBologna.js";
import { areaIndexDoc, crawlAvesis } from "../crawler/fetchAvesis.js";
import { CALENDAR_URL, crawlCalendar } from "../crawler/fetchCalendar.js";
import { crawlSchedule, type ScheduleData } from "../crawler/fetchSchedule.js";
import { crawlSite, type CrawledDoc } from "../crawler/fetchSite.js";
import { locationDocs } from "../crawler/locations.js";
import { indexDocument, removeSourcePrefix, removeSources } from "../crawler/indexer.js";
import { SITE_BASE } from "../crawler/sources.js";
import { staffCardDocs } from "../crawler/staffCards.js";
import { pool } from "../db/pool.js";
import { loadRegulation } from "../ingest/regulation.js";
import { AREAS_FILE, type StaffAreas } from "../rag/areas.js";
import { COURSES_FILE } from "../rag/courses.js";
import { PUBLICATIONS_FILE, type StaffPublications } from "../rag/publications.js";
import { SCHEDULE_FILE } from "../rag/schedule.js";

const LEGACY_SOURCES = [
    "general-information.pdf",
    "internship-general.pdf",
    "internship-important.pdf",
    "lesson-plan.md",
    "exam-regulations.pdf", // eski, madde bilgisi olmadan parçalanmış yönetmelik kaydı
];

/** Yönetmelik PDF'i elle indirilir; tarama sırasında madde madde indekslenir */
const REGULATION_FILE = path.resolve("..", "data", "raw", "exam-regulations.pdf");

/** Hoca kartları ve alan listesi AVESİS adresiyle kaydedilir; yeni taramada eskileri bu önekle silinir */
const AVESIS_PREFIX = "https://avesis.cumhuriyet.edu.tr/";
const STAFF_PAGE = new URL("/kisiler/akademik", SITE_BASE).href;

/** Ders programı PDF bağlantısının bulunduğu bölüm sayfası */
const SCHEDULE_PAGE = "ceng:lisans-ders-programi";
/** Ders programı belgelerinin kaynak adresi bu önekle başlar; yeni dönemde eskileri silmek için */
const SCHEDULE_PREFIX = new URL("/api/files/download/", SITE_BASE).href;
const BOLOGNA_COURSE = "bologna:ders-";

const OUT_DIR = path.resolve("..", "data", "crawled");
const dryRun = process.argv.includes("--dry");

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

try {
    console.log("Bölüm sitesi taranıyor...");
    const site = await crawlSite();
    console.log("Bologna Bilgi Paketi taranıyor (birkaç dakika sürebilir)...");
    const bologna = await crawlBologna();
    const errors = [...site.errors, ...bologna.errors];

    console.log("Ders programı PDF'i okunuyor...");
    // Bologna'daki düzgün ders adları ("VERİ YAPILARI" yerine "Veri Yapıları")
    const names = new Map(
        bologna.docs
            .filter((d) => d.source.startsWith(BOLOGNA_COURSE))
            .map((d) => {
                const code = d.source.slice(BOLOGNA_COURSE.length);
                return [code, d.title.slice(code.length + 1).replace(/ Dersi$/, "")] as const;
            }),
    );
    const pdfUrl = site.docs
        .find((d) => d.source === SCHEDULE_PAGE)
        ?.files.find((f) => f.toLowerCase().endsWith(".pdf"));
    let schedule: CrawledDoc[] = [];
    let scheduleData: ScheduleData | undefined;
    if (!pdfUrl) {
        errors.push("Ders programı: PDF bağlantısı bulunamadı");
    } else {
        try {
            const parsed = await crawlSchedule(pdfUrl, names);
            schedule = parsed.docs;
            scheduleData = parsed.data;
        } catch (err) {
            errors.push(`Ders programı: ${message(err)}`);
        }
    }

    console.log("Yönetmelik okunuyor...");
    let regulation: CrawledDoc[] = [];
    try {
        regulation = await loadRegulation(REGULATION_FILE);
    } catch (err) {
        errors.push(`Yönetmelik: ${message(err)}`);
    }

    console.log("Akademik takvim taranıyor...");
    let calendar: CrawledDoc[] = [];
    try {
        calendar = await crawlCalendar();
    } catch (err) {
        errors.push(`Akademik takvim: ${message(err)}`);
    }

    console.log(`AVESİS profilleri ve yayın listeleri taranıyor (${site.staff.filter((p) => p.link).length} hoca)...`);
    const avesis = await crawlAvesis(
        site.staff.flatMap((p) => (p.link ? [{ name: p.name, link: p.link }] : [])),
    );
    errors.push(...avesis.errors);
    // Hoca kartı: iletişim + oda (bölüm sitesi) + araştırma alanları (AVESİS) + bu dönemki dersler (ders programı)
    const cards = site.staff.length > 0 ? staffCardDocs(site.staff, avesis.infos, scheduleData, STAFF_PAGE) : [];
    if (avesis.infos.length > 0) cards.push(areaIndexDoc(avesis.infos));
    // Bina/kat bilgileri: Fakülte Lab. (fakülte sayfası) ve bölümden alınan derslik, laboratuvar, ofis konumları
    const locations = locationDocs(site.staff);

    const docs = [...site.docs, ...bologna.docs, ...schedule, ...regulation, ...calendar, ...cards, ...locations];

    await mkdir(OUT_DIR, { recursive: true });
    for (const doc of docs) {
        await writeFile(path.join(OUT_DIR, `${doc.source.replace(":", "_")}.md`), doc.text, "utf8");
    }
    // Gün/saat sorularını kodla süzmek için yapılandırılmış ders programı (sunucu bu dosyayı okur)
    if (scheduleData) {
        await writeFile(SCHEDULE_FILE, JSON.stringify(scheduleData, null, 2), "utf8");
        console.log(`Ders programı verisi yazıldı: ${scheduleData.sessions.length} ders saati`);
    }
    // "X alanında çalışan hocalar" sorularını kodla süzmek için hocaların alanları (sunucu bu dosyayı okur)
    if (avesis.infos.length > 0) {
        const areas: StaffAreas[] = avesis.infos.map((i) => ({ name: i.name, link: i.link, areas: Object.fromEntries(i.areas) }));
        await writeFile(AREAS_FILE, JSON.stringify(areas, null, 2), "utf8");
        console.log(`Hoca alanları verisi yazıldı: ${areas.length} hoca`);
    }
    // "X hocanın yayınları" sorularını kodla cevaplamak için yayın listeleri (sunucu bu dosyayı okur)
    if (avesis.infos.some((i) => i.publications.length > 0)) {
        const pubs: StaffPublications[] = avesis.infos.map((i) => ({ name: i.name, link: i.link, publications: i.publications }));
        await writeFile(PUBLICATIONS_FILE, JSON.stringify(pubs, null, 2), "utf8");
        const total = pubs.reduce((n, p) => n + p.publications.length, 0);
        console.log(`Hoca yayınları verisi yazıldı: ${pubs.length} hoca, ${total} yayın`);
    }
    // "X dersleri hangileri?" sorularını kodla süzmek için ders kataloğu (sunucu bu dosyayı okur)
    if (bologna.catalog.length > 0) {
        await writeFile(COURSES_FILE, JSON.stringify(bologna.catalog, null, 2), "utf8");
        const withContent = bologna.catalog.filter((c) => c.aim || c.content).length;
        console.log(`Ders kataloğu yazıldı: ${bologna.catalog.length} ders (${withContent} dersin amacı/içeriği var)`);
    }
    if (bologna.skipped.length > 0) {
        console.log(
            `Bilgi paketi boş olduğu için atlanan dersler (${bologna.skipped.length}): ${bologna.skipped.join(", ")}`,
        );
    }
    if (dryRun) {
        console.log(
            `Deneme modu: bölüm sitesinden ${site.docs.length}, Bologna'dan ${bologna.docs.length}, ` +
                `ders programından ${schedule.length}, yönetmelikten ${regulation.length}, takvimden ${calendar.length}, ` +
                `hoca kartlarından ${cards.length}, konum bilgisinden ${locations.length} belge dosyaya yazıldı, ` +
                "veritabanına dokunulmadı.",
        );
    } else {
        const removed = await removeSources(LEGACY_SOURCES);
        console.log(`Eski kaynaklardan silinen parça: ${removed}`);
        // Sadece yeni program başarıyla okunduysa eski dönemin kayıtlarını sil
        if (schedule.length > 0) {
            const old = await removeSourcePrefix(SCHEDULE_PREFIX);
            console.log(`Eski ders programından silinen parça: ${old}`);
        }
        // Ayrılan hocaların kartları kalmasın: AVESİS okunduysa eski kartları sil
        if (avesis.infos.length > 0) {
            const old = await removeSourcePrefix(AVESIS_PREFIX);
            console.log(`Eski hoca kartlarından silinen parça: ${old}`);
        }
        // Yeni öğretim yılında dönem adları değişir: takvim okunduysa eskilerini sil
        if (calendar.length > 0) {
            const old = await removeSourcePrefix(CALENDAR_URL);
            console.log(`Eski akademik takvimden silinen parça: ${old}`);
        }

        const results: { belge: string; parça: number }[] = [];
        for (const doc of docs) {
            try {
                results.push({ belge: doc.title, parça: await indexDocument(doc) });
            } catch (err) {
                errors.push(`${doc.url}: ${message(err)}`);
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