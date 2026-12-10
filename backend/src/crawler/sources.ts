export const SITE_BASE = "https://ceng1.cumhuriyet.edu.tr";

/** Siteyi yormamak için istekler arası bekleme */
export const REQUEST_DELAY_MS = 500;

/** Kim olduğumuzu belirten nazik User-Agent */
export const USER_AGENT = "cu-ceng-chatbot/1.0 (staj projesi; bolum belgelerinin indekslenmesi)";

export interface PageSource {
    slug: string;   // API kimliği: /api/department-info/{slug}
    title: string;  // Belgenin başına yazılacak bağlam başlığı
    path: string;   // Sitedeki sayfa yolu (kaynak bağlantısı için)
}

export const PAGES: PageSource[] = [
    { slug: "bolum-genel", title: "Bölüm Hakkında - Genel Bilgiler", path: "/bolum/genel" },
    { slug: "bolum-iletisim", title: "Bölüm İletişim Bilgileri", path: "/bolum/iletisim" },
    { slug: "kisiler-yonetim", title: "Bölüm Yönetimi", path: "/kisiler/yonetim" },
    { slug: "kisiler-idari", title: "İdari Personel", path: "/kisiler/idari" },
    { slug: "kisiler-akademik", title: "Akademik Personel", path: "/kisiler/akademik" },
    { slug: "lisans-genel", title: "Lisans Programı - Genel Bilgiler", path: "/lisans/genel" },
    { slug: "lisans-dersler", title: "Lisans - Ders Planı ve Ders İçerikleri", path: "/lisans/dersler" },
    { slug: "lisans-ders-programi", title: "Lisans - Haftalık Ders Programı", path: "/lisans/program" },
    { slug: "lisans-sinav", title: "Lisans - Sınav Kuralları", path: "/lisans/sinav-kurallari" },
    { slug: "lisans-muafiyet", title: "Lisans - Ders Muafiyeti", path: "/lisans/muafiyet" },
    { slug: "lisans-onsartli", title: "Lisans - Ön Şartlı Dersler", path: "/lisans/on-sartli" },
    { slug: "lisans-oryantasyon", title: "Lisans - Oryantasyon", path: "/lisans/oryantasyon" },
    { slug: "lisans-danisman", title: "Lisans - Danışman Öğretim Üyeleri", path: "/lisans/danisman-ekip" },
    { slug: "lisans-bitirme", title: "Lisans - Bitirme Projesi", path: "/lisans/bitirme" },
    { slug: "lisans-ciftanadal", title: "Lisans - Çift Anadal ve Yandal", path: "/lisans/cift-anadal" },
    { slug: "lisans-erasmus", title: "Lisans - Erasmus", path: "/lisans/erasmus" },
    { slug: "staj-tanimlar", title: "Staj - Tanımlar ve Genel Kurallar", path: "/lisans/staj/tanimlar" },
    { slug: "staj-onemli", title: "Staj - Staj Öncesi ve Sonrası Yapılacaklar", path: "/lisans/staj/onemli" },
    { slug: "staj-sss", title: "Staj - Sık Sorulan Sorular", path: "/lisans/staj/sss" },
    { slug: "staj-7-1", title: "İşletmede Mesleki Eğitim (7+1)", path: "/lisans/staj/7-1" },
];

export const FORMS_SOURCE = { slug: "formlar", title: "Formlar ve Dilekçeler", path: "/formlar" };