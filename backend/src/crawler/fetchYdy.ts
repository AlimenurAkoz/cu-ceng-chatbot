import { load } from "cheerio";
import type { CrawledDoc } from "./fetchSite.js";
import { USER_AGENT } from "./sources.js";

export const YDY_INTRO_URL = "https://ydy.cumhuriyet.edu.tr/1784-genel-tanitim";

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export function parseYdyIntro(html: string): CrawledDoc | undefined {
    const $ = load(html);
    const paragraphs = $(".dh-icerik p")
        .map((_, el) => clean($(el).text()))
        .get()
        .filter(Boolean);
    if (paragraphs.length === 0) return undefined;
    const text = paragraphs.join("\n\n");

    // Sayfadaki cümle bölüme göre açıkça yazılır; sayfa değişirse bu satır da eklenmez
    const optional = /Mühendislik Fakültesi tüm bölümleri için İsteğe Bağlı Hazırlık/i.test(text);
    const mandatory = /Nanoteknoloji Mühendisliği Zorunlu Hazırlık/i.test(text);
    const summary = optional
        ? `Bu sayfaya göre Bilgisayar Mühendisliği (Mühendislik Fakültesi) için isteğe bağlı yabancı dil hazırlık sınıfı vardır: öğrenci isterse hazırlık okuyabilir, ama hazırlık zorunlu değildir.${mandatory ? " Mühendislik Fakültesinde zorunlu hazırlık yalnızca Nanoteknoloji Mühendisliği içindir." : ""} Hazırlık eğitimini Yabancı Diller Yüksekokulu verir.`
        : "";

    const title = "Yabancı Diller Yüksekokulu - Hazırlık Sınıfı (zorunlu / isteğe bağlı hazırlık olan bölümler)";
    return {
        source: "ydy:genel-tanitim",
        title,
        url: YDY_INTRO_URL,
        text: [`# ${title}`, summary, text].filter(Boolean).join("\n\n"),
        files: [],
    };
}

export async function crawlYdyIntro(): Promise<CrawledDoc> {
    const res = await fetch(YDY_INTRO_URL, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`${YDY_INTRO_URL}: HTTP ${res.status}`);
    const doc = parseYdyIntro(await res.text());
    if (!doc) throw new Error(`${YDY_INTRO_URL}: metin bulunamadı (sayfa yapısı değişmiş olabilir)`);
    return doc;
}