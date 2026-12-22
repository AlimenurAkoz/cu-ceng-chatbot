import { fold } from "../rag/topics.js";
import type { CrawledDoc, StaffInfo } from "./fetchSite.js";
import { SITE_BASE } from "./sources.js";

/**
 * Bölümün derslik, laboratuvar ve ofis konumları.
 * Fakülte Lab. (B binası, oda 204) fakültenin "Bilgisayar Laboratuvarlarımız" sayfasından alındı; sayfadaki
 * bilgiler resim içinde olduğu için elle yazıldı. Diğer konumlar bölümden alınan bilgidir (resmî sayfada yok).
 */
export const LAB_PAGE_URL = "https://muhendislik.cumhuriyet.edu.tr/5332-bilgisayar-laboratuvarlarimiz";
const LOCATION_URL = `${new URL("/bolum/iletisim", SITE_BASE).href}#konum`;

interface Place {
    match: RegExp;          // katlanmış (küçük harf, şapkasız, noktasız) yazıma uygulanır
    name: (m: RegExpMatchArray) => string;
    floor: number;
}

// Sıra önemli: "Bilgisayar Lab." numaralı derslikten önce denenir.
// Ders programı PDF'indeki yazım hataları da yakalanır ("Netrwork", "Netwrok", "Bilgisyar 3", "Bilgisayar. Lab.").
const PLACES: Place[] = [
    { match: /net\w*/, name: () => "Network Sistemleri Lab.", floor: 1 },
    { match: /gomulu/, name: () => "Gömülü Sistemler Lab.", floor: 1 },
    { match: /fakulte/, name: () => "Fakülte Lab. / Bilgisayar Lab-1, oda 204", floor: 2 },
    { match: /bilgi?s\w*\s*lab/, name: () => "Bilgisayar Lab.", floor: 1 },
    { match: /bilgi?s\w*\s*([1-4])(?!\d)/, name: (m) => `Bilgisayar ${m[1]} dersliği`, floor: 3 },
];

const where = (floor: number) => `B blok, ${floor}. kat`;

/** "Bilgisyar 3" → "Bilgisayar 3 dersliği (B blok, 3. kat)"; tanınmayan derslik olduğu gibi kalır */
function describePart(part: string): string {
    const key = fold(part).replace(/\./g, " ").replace(/\s+/g, " ").trim();
    for (const p of PLACES) {
        const m = key.match(p.match);
        if (m) return `${p.name(m)} (${where(p.floor)})`;
    }
    return part;
}

/** Ders programındaki derslik adını düzeltir ve konumunu ekler. "A - B" iki yerde birlikte yapılan ders demektir. */
export function describeRoom(raw: string): string {
    const parts = raw.trim().split(/\s+[-–]\s+/).filter(Boolean);
    if (parts.length === 0) return raw.trim();
    const described = parts.map(describePart);
    return described.length > 1 ? `${described.join(" ve ")}; ders iki mekânda birlikte yapılır` : (described[0] ?? raw.trim());
}

/** "BM215" → "BM215 (B blok, 2. kat)": BM'den sonraki ilk rakam kat numarasıdır */
export function describeOffice(office: string): string {
    const m = office.match(/BM\s*-?\s*(\d)\d{2}/i);
    return m ? `${office} (${where(Number(m[1]))})` : office;
}

/** Konum belgeleri: resmî lab sayfasından Fakülte Lab. ve bölümden alınan konum bilgileri ayrı tutulur */
export function locationDocs(staff: StaffInfo[]): CrawledDoc[] {
    const labTitle = "Mühendislik Fakültesi B Binası Bilgisayar Laboratuvarı (Lab-1, ders programındaki Fakülte Lab.)";
    const lab: CrawledDoc = {
        source: "konum:fakulte-lab1",
        title: labTitle,
        url: LAB_PAGE_URL,
        text: [
            `# ${labTitle}`,
            "Ders programında \"Fakülte Lab.\" olarak geçen laboratuvar, Mühendislik Fakültesi B binasındaki 204 numaralı Bilgisayar Lab-1'dir (2. kat).",
            "Laboratuvarda 35 bilgisayar (i5-3340, 4 GB RAM) vardır. Dizüstü bilgisayar getiren öğrenciler için boş masalar ayrılmıştır. Laboratuvarda eduroam kablosuz ağı vardır.",
            "Yüklü programlar: Windows 10, Office 2016, AutoCAD 2013, Matlab R2011a, Anaconda 3 ve Spyder, IntelliJ IDEA, Dev C++.",
            "Mühendislik Fakültesinin A binasındaki bilgisayar laboratuvarları (Z01 ve Z04) diğer bölümlerin dersleri için kullanılır.",
        ].join("\n\n"),
        files: [],
    };

    const offices = staff
        .filter((p) => p.office)
        .toSorted((a, b) => (a.office ?? "").localeCompare(b.office ?? "", "tr"))
        .map((p) => `- ${describeOffice(p.office ?? "")}: ${p.name}`);
    const deptTitle = "Bilgisayar Mühendisliği Bölümü - Derslik, Laboratuvar ve Ofis Konumları (bina, kat)";
    const dept: CrawledDoc = {
        source: "konum:bolum",
        title: deptTitle,
        url: LOCATION_URL,
        text: [
            `# ${deptTitle}`,
            "Bilgisayar Mühendisliği Bölümü, Mühendislik Fakültesi B blokta (B binası) bulunur. Bölüme ait tüm derslik, laboratuvar ve ofisler B bloktadır.",
            [
                "Katlara göre:",
                "- 1. kat: Bilgisayar Lab., Network Sistemleri Lab., Gömülü Sistemler Lab.",
                "- 2. kat: Bölüm ve öğretim elemanı ofisleri (BM ile başlayan oda kodları), Fakülte Lab. (Bilgisayar Lab-1, oda 204)",
                "- 3. kat: Bilgisayar 1, Bilgisayar 2, Bilgisayar 3 ve Bilgisayar 4 derslikleri",
            ].join("\n"),
            "Oda kodlarında BM'den sonraki ilk rakam kat numarasıdır (ör. BM215: B blok, 2. kat). Ders programında \"Bilgisayar 1 - Gömülü Sist. Lab.\" gibi iki yer yazan dersler iki mekânda birlikte yapılır.",
            offices.length > 0 ? `Öğretim elemanı ofisleri:\n${offices.join("\n")}` : "",
            "Not: Bölümün 2. katta olduğu bölüm sitesinin iletişim sayfasında yazar. Diğer konum bilgileri bölümden alınmıştır, resmî bir sayfada yayımlanmamıştır.",
        ].filter(Boolean).join("\n\n"),
        files: [],
    };
    return [lab, dept];
}