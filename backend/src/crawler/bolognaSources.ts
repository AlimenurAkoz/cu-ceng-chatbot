export const BOLOGNA_BASE = "https://obs.cumhuriyet.edu.tr/oibs/bologna/";

/** Bologna sistemindeki program kimliği: Bilgisayar Mühendisliği (örgün öğretim) */
export const PROGRAM_UNIT_ID = 123;
export const PROGRAM_NAME = "Bilgisayar Mühendisliği";

export interface GeneralPage {
    id: number;     // dynConPage.aspx?curPageId={id}
    title: string;  // Belgenin başına yazılacak bağlam başlığı
}

// Öğrenciyi ilgilendiren, gerçek içerik barındıran genel sayfalar
export const GENERAL_PAGES: GeneralPage[] = [
    { id: 103, title: "Üniversite İletişim Bilgileri" },
    { id: 105, title: "Üniversite İsim ve Adres Bilgileri" },
    { id: 104, title: "AKTS Kataloğu (Kredi Sistemi)" },
    { id: 109, title: "Önceki Öğrenmenin Tanınması (Yatay Geçiş ve Muafiyet)" },
    { id: 111, title: "Akademik Danışmanlık" },
    { id: 112, title: "Uluslararasılaşma (Erasmus, Farabi, Mevlana)" },
    { id: 114, title: "Bölüm Erasmus Koordinatörleri" },
    { id: 301, title: "Kampüs ve Beslenme Olanakları" },
    { id: 302, title: "Yemekhane" },
    { id: 303, title: "Sağlık Hizmetleri" },
    { id: 304, title: "Spor ve Sosyal Yaşam" },
    { id: 305, title: "Öğrenci Kulüpleri ve Toplulukları" },
    { id: 307, title: "Faydalı Telefon Numaraları" },
    { id: 308, title: "Yaşam Masrafları" },
    { id: 309, title: "Konaklama ve Yurtlar" },
    { id: 310, title: "Öğrenciler İçin Finansal Destek (Burslar)" },
    { id: 311, title: "Engelli Öğrenci Hizmetleri" },
    { id: 312, title: "Staj Sigortası" },
    { id: 313, title: "Üniversitemize Gelen Yabancı Değişim Öğrencileri İçin Pratik Bilgiler" },    { id: 314, title: "Dil Dersleri (Hazırlık ve Yabancı Dil)" },
    { id: 315, title: "Uluslararası Programlar" },
    { id: 316, title: "Öğrenci İşleri Daire Başkanlığı" },
    { id: 317, title: "Öğrenim Hizmetleri (Kütüphane)" },
];