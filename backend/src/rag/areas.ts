import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** npm run crawl bu dosyayı yazar; sunucu ilk ihtiyaçta okur */
export const AREAS_FILE = resolve(import.meta.dirname, "../../../data/crawled/hoca-alanlari.json");
/** fetchAvesis.ts'teki alan listesi belgesinin adresi (aramada bu belge yerine süzülmüş liste kullanılır) */
export const AREA_INDEX_URL = "https://avesis.cumhuriyet.edu.tr/#bolum-alanlar";

export interface StaffAreas {
    name: string;
    link: string;
    areas: Record<string, string>; // "Araştırma alanları" → "Yapay Zeka, Doğal Dil İşlemesi, ..."
}

/** Türkçe harfleri ve şapkaları sadeleştirir: "Yapay Zekâ" → "yapay zeka" */
const fold = (s: string) =>
    s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

/** Soru "alan" sorusu mu: alan/çalışma kelimesi + kişi soran kelime birlikte geçmeli */
const INTENT = /alan|calis|arastir|uzman|ilgilen/;
const WHO = /hoca|kim|ogretim|akademisyen|danisman/;

/**
 * Öğrencinin kullandığı ifade → AVESİS'teki alan adlarında aranacak ifade.
 * Yapay zekâ geniş tutulur: makine öğrenmesi, örüntü tanıma, doğal dil işleme vb. de yapay zekâ alanındadır.
 */
const TOPICS: { name: string; question: RegExp; area: RegExp }[] = [
    {
        name: "Yapay zekâ",
        question: /yapay zek|(?<![a-z])(yz|ai)(?![a-z])/,
        area: /yapay zek|makine ogren|bilgisayar(da)? ogren|derin ogren|(?<![a-z])oruntu|sinir(sel)? ag|dogal dil|bilgisayarla gorme|bulanik|evrimsel|zeki sistem|uzman sistem/,
    },
    { name: "Makine öğrenmesi", question: /makine ogren|machine learning/, area: /makine ogren|bilgisayar(da)? ogren|(?<![a-z])oruntu/ },
    { name: "Derin öğrenme", question: /derin ogren|deep learning/, area: /derin ogren|sinir(sel)? ag/ },
    { name: "Yapay sinir ağları", question: /sinir(sel)? ag/, area: /sinir(sel)? ag|derin ogren/ },
    { name: "Doğal dil işleme", question: /dogal dil|(?<![a-z])nlp(?![a-z])|metin madenc/, area: /dogal dil|metin/ },
    { name: "Veri madenciliği / veri bilimi", question: /veri madenc|veri bilim|buyuk veri/, area: /veri madenc|veri bilim|buyuk veri|veri analiz/ },
    { name: "Görüntü işleme", question: /goruntu|bilgisayarli goru|bilgisayarla gorme/, area: /goruntu|bilgisayarli goru|bilgisayarla gorme/ },
    { name: "Siber güvenlik", question: /guvenlik|siber|kript|sifrele/, area: /guvenl|kript|sifre|bilgi gizle/ },
    { name: "Bilgisayar ağları", question: /(?<![a-z])ag(lar|larda|lari)?(?![a-z])|network/, area: /bilgisayar ag|ag teknoloj|ag guvenl|kablosuz/ },
    { name: "Biyoinformatik", question: /biyo ?[ei]nformatik/, area: /biyo ?[ei]nformatik/ },
    { name: "Veritabanı", question: /veri ?taban|database|sql/, area: /veri ?taban/ },
    { name: "Yazılım mühendisliği", question: /yazilim/, area: /yazilim/ },
    { name: "Gömülü sistemler / IoT", question: /gomulu|nesnelerin internet|(?<![a-z])iot(?![a-z])/, area: /gomulu|nesnelerin internet|mikro/ },
    { name: "Optimizasyon", question: /optimizasyon|eniyileme|sezgisel/, area: /optimizasyon|eniyileme|sezgisel/ },
];

/** Genel eşleştirmede alan adı sayılmayacak soru kelimeleri */
const STOP = /^(alan|calis|arastir|ilgilen|uzman|hoca|kim|hangi|olan|var|bolum|ogretim|akademisyen|danisman|konu|uzerine|yapan|bilgisayar|muhendis|ders|neler|nedir|kimler|mevcut|acaba|icin|olarak|yapmak|kime|hangisi|veren)/;

let cache: StaffAreas[] | null | undefined;
function loadAreas(): StaffAreas[] | undefined {
    if (cache === undefined) {
        cache = existsSync(AREAS_FILE) ? (JSON.parse(readFileSync(AREAS_FILE, "utf8")) as StaffAreas[]) : null;
    }
    return cache ?? undefined;
}
export function setAreasForTest(data: StaffAreas[] | null): void {
    cache = data;
}

/**
 * Bir hocanın alanları tek tek: "Yapay Zeka", "Doğal Dil İşlemesi", ...
 * Hocanın kendi seçtiği AVESİS alanları esas alınır; WoS/Scopus alanları yayın yaptığı dergilerin geniş kategorileridir
 * ("Bilgisayar Ağları ve İletişim" gibi), sadece AVESİS alanı yoksa kullanılır.
 */
const areaItems = (s: StaffAreas) => {
    const own = s.areas["Araştırma alanları"];
    const values = own ? [own] : Object.values(s.areas);
    return [...new Set(values.flatMap((v) => v.split(",").map((x) => x.trim()).filter(Boolean)))];
};

const surname = (name: string) => fold(name.split(/\s+/).at(-1) ?? "");

export interface AreaAnswer {
    answer: string;
    sources: { source: string; title: string }[];
}

/**
 * "Yapay zekâ alanında çalışan hocalar kimler?" gibi sorulara cevabı doğrudan kod yazar, model çağrılmaz.
 * Küçük model uzun listeyi kısaltıyor ya da cevap sınırına takılıp yarıda kesiyordu.
 * Şu durumlarda undefined döner ve soru normal aramaya gider:
 * - soru alan sorusu değilse,
 * - soruda bir hocanın adı geçiyorsa (o soruyu hoca kartı cevaplar),
 * - bilinmeyen kelimeler hiçbir alanla eşleşmediyse (alan sorusu sanılan başka bir soru olabilir).
 */
export function areaAnswer(question: string): AreaAnswer | undefined {
    const q = fold(question);
    if (!INTENT.test(q) || !WHO.test(q)) return undefined;
    const staff = loadAreas();
    if (!staff || staff.length === 0) return undefined;
    if (staff.some((s) => new RegExp(`(?<![a-z])${surname(s.name)}`).test(q))) return undefined;

    // 1) Bilinen konu (eş anlamlılarla); 2) bilinmiyorsa sorudaki kelimeler aynı alan adında birlikte geçmeli.
    // Ekleri atmak için kelimenin ilk 5 harfi aranır: "robotik" → "robot"
    // Birden fazla konu geçerse ("görüntü işleme alanındaki yapay zekâ ..." gibi, soru yeniden yazılırken önceki konu
    // eklenebiliyor): geniş "Yapay zekâ" yerine daha özel konu, o da birden fazlaysa soruda önce geçen seçilir
    const found = TOPICS.map((t) => ({ t, at: q.search(t.question) })).filter((x) => x.at >= 0);
    const specific = found.filter((x) => x.t.name !== "Yapay zekâ");
    const topic = (specific.length > 0 ? specific : found).sort((a, b) => a.at - b.at)[0]?.t;
    const words = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.test(w));
    const stems = words.map((w) => w.slice(0, 5));
    const matches = (item: string) => {
        const f = fold(item);
        return topic ? topic.area.test(f) : stems.length > 0 && stems.every((w) => f.includes(w));
    };
    const indexSource = [{ source: AREA_INDEX_URL, title: "Bölüm Hocalarının Araştırma Alanları (AVESİS)" }];

    // Konu yok ("Hocaların çalışma alanları neler?"): tüm liste
    if (!topic && words.length === 0) {
        const all = staff.map((s) => `- ${s.name}: ${areaItems(s).join(", ") || "AVESİS'te belirtilmemiş"}`);
        return { answer: `Bölüm hocalarının AVESİS'teki araştırma alanları:\n${all.join("\n")}`, sources: indexSource };
    }

    const hits = staff.flatMap((s) => {
        const items = areaItems(s).filter(matches);
        return items.length > 0 ? [{ s, items }] : [];
    });
    const raw = topic?.name ?? words.join(" ");
    const what = raw.charAt(0).toLocaleUpperCase("tr") + raw.slice(1); // "biyoinformatik" → "Biyoinformatik"
    if (hits.length === 0) {
        if (!topic) return undefined;
        return {
            answer: `AVESİS'te "${what}" alanını araştırma alanı olarak belirten bir hoca bulunmuyor. ` +
                `Tüm hocaların alanlarını görmek için "Hocaların çalışma alanları neler?" diye sorabilirsiniz.`,
            sources: indexSource,
        };
    }
    const lines = hits.map(({ s, items }) => `- ${s.name}: ${items.join(", ")}`);
    return {
        answer: `${what} alanında çalışan hocalar (AVESİS araştırma alanlarına göre, ${hits.length} kişi):\n${lines.join("\n")}`,
        // Kaynak olarak her hocanın AVESİS profili
        sources: hits.map(({ s }) => ({ source: s.link, title: `${s.name} - AVESİS profili` })),
    };
}