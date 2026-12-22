/**
 * "Alana göre hoca" ve "konuya göre ders" sorularının ortak konu sözlüğü.
 * Bütün ifadeler fold() ile sadeleştirilmiş metinde aranır (küçük harf, Türkçe harfler ve şapkalar yok).
 * - question: öğrencinin soruda kullandığı ifadeler
 * - area:     AVESİS araştırma alanlarında aranacak ifade (yoksa bu konu hoca sorularında kullanılmaz)
 * - course:   ders adlarında aranacak ifade (yoksa bu konu ders sorularında kullanılmaz)
 * - pub:      yayın başlıklarında aranacak ifade (başlıkların çoğu İngilizce olduğu için İngilizce karşılıklar da var)
 * - content:  ders amacı/içeriğinde aranacak ifade (yoksa ikinci liste çıkmaz; "yazılım" gibi her derste geçen
 *             kelimeler için kapalı tutulur)
 */
export interface Topic {
    name: string;
    question: RegExp;
    area?: RegExp;
    course?: RegExp;
    content?: RegExp;
    pub?: RegExp;
}

/** Türkçe harfleri ve şapkaları sadeleştirir: "Yapay Zekâ" → "yapay zeka", "Arslan'ın" → "arslan'in" */
export const fold = (s: string) =>
    s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

/** Geniş konu: soruda daha özel bir konu da geçiyorsa o seçilir */
const BROAD = "Yapay zekâ";

export const TOPICS: Topic[] = [
    {
        name: "Yapay zekâ",
        question: /yapay zek|(?<![a-z])(yz|ai)(?![a-z])/,
        area: /yapay zek|makine ogren|bilgisayar(da)? ogren|derin ogren|(?<![a-z])oruntu|sinir(sel)? ag|dogal dil|bilgisayarla gorme|bulanik|evrimsel|zeki sistem|uzman sistem/,
        course: /yapay zek|makine ogren|derin ogren|sinir(sel)? ag|dogal dil|bulanik mantik|uzman sistem/,
        content: /yapay zek|makine ogren|derin ogren|yapay sinir|sinir aglar|dogal dil|bulanik mantik|uzman sistem|siniflandirma algoritma|karar agac|genetik algoritma|evrimsel algoritma|sezgisel algoritma/,
        pub: /artificial intelligence|machine learning|deep learning|neural network|yapay zek|makine ogren|derin ogren|sinir ag|classif|siniflandir|natural language|dogal dil|computer vision|pattern recognition|oruntu tani/,
    },
    {
        name: "Makine öğrenmesi",
        question: /makine ogren|machine learning/,
        area: /makine ogren|bilgisayar(da)? ogren|(?<![a-z])oruntu/,
        course: /makine ogren|derin ogren/,
        content: /makine ogren|derin ogren|siniflandirma|kumeleme/,
        pub: /machine learning|makine ogren|classif|siniflandir|clustering|kumele|regression|ensemble|feature selection|ozellik sec/,
    },
    {
        name: "Derin öğrenme",
        question: /derin ogren|deep learning/,
        area: /derin ogren|sinir(sel)? ag/,
        course: /derin ogren|sinir(sel)? ag/,
        content: /derin ogren|evrisimli sinir/,
        pub: /deep learning|derin ogren|convolutional|evrisimli|(?<![a-z])(cnn|lstm)(?![a-z])|transformer|neural network|sinir ag/,
    },
    {
        name: "Yapay sinir ağları",
        question: /sinir(sel)? ag/,
        area: /sinir(sel)? ag|derin ogren/,
        course: /sinir(sel)? ag|derin ogren/,
        content: /sinir(sel)? ag/,
        pub: /neural network|sinir ag/,
    },
    {
        name: "Doğal dil işleme",
        question: /dogal dil|(?<![a-z])nlp(?![a-z])|metin madenc/,
        area: /dogal dil|metin/,
        course: /dogal dil|metin madenc/,
        content: /dogal dil|metin madenc/,
        pub: /natural language|dogal dil|text (mining|classification)|metin|sentiment|duygu analiz|turkish texts/,
    },
    {
        name: "Veri madenciliği / veri bilimi",
        question: /veri madenc|veri bilim|buyuk veri/,
        area: /veri madenc|veri bilim|buyuk veri|veri analiz/,
        course: /veri madenc|veri bilim|buyuk veri|veri analiz/,
        content: /veri madenc|veri bilimi/,
        pub: /data mining|veri madenc|big data|buyuk veri|data analy|veri analiz/,
    },
    {
        name: "Görüntü işleme",
        question: /goruntu|bilgisayarli goru|bilgisayarla gorme/,
        area: /goruntu|bilgisayarli goru|bilgisayarla gorme/,
        course: /goruntu|bilgisayarli goru|bilgisayarla gorme/,
        content: /goruntu isle|bilgisayarli goru|bilgisayarla gorme/,
        pub: /(?<![a-z])image|goruntu|computer vision|bilgisayarli goru|video/,
    },
    {
        name: "Siber güvenlik",
        question: /guvenlik|siber|kript|sifrele/,
        area: /guvenl|kript|sifre|bilgi gizle/,
        // "İş Sağlığı ve Güvenliği" karışmasın diye sadece "güvenlik" aranmaz
        course: /siber|bilgi guvenl|ag guvenl|kript/,
        content: /siber|bilgi guvenl|ag guvenl|kript|sifrele/,
        pub: /security|(?<!sagligi ve )guvenl|cyber|siber|intrusion|saldiri|malware|attack|privacy|mahremiyet|gizlilik|encrypt|sifrele|steganograph|bilgi gizle/,
    },
    {
        name: "Bilgisayar ağları",
        question: /(?<![a-z])ag(lar|larda|lari|larla|larin)?(?![a-z])|network/,
        area: /bilgisayar ag|ag teknoloj|ag guvenl|kablosuz/,
        course: /bilgisayar ag|ag teknoloj|ag programla|kablosuz/,
        content: /bilgisayar ag|ag protokol|tcp|kablosuz ag|ag guvenl|ag temel/,
        pub: /(?<!neural )network|(?<!sinir )(?<![a-z])ag(lar|lari|larda)?(?![a-z])|wireless|kablosuz/,
    },
    {
        name: "Biyoinformatik",
        question: /biyo ?[ei]nformatik/,
        area: /biyo ?[ei]nformatik/,
        course: /biyo ?[ei]nformatik/,
        content: /biyo ?[ei]nformatik/,
        pub: /bioinformatic|biyo ?[ei]nformatik|protein|(?<![a-z])dna(?![a-z])|gene expression/,
    },
    {
        name: "Veritabanı",
        question: /veri ?taban|database|sql/,
        area: /veri ?taban/,
        course: /veri ?taban/,
        content: /veri ?taban|sql/,
        pub: /database|veri ?taban|(?<![a-z])sql/,
    },
    {
        name: "Yazılım mühendisliği",
        question: /yazilim/,
        area: /yazilim/,
        course: /yazilim/,
        content: /yazilim muhendis|yazilim gelistirme sure|yazilim yasam dongu/,
        pub: /software|yazilim/,
    },
    {
        name: "Gömülü sistemler / IoT",
        question: /gomulu|nesnelerin internet|(?<![a-z])iot(?![a-z])/,
        area: /gomulu|nesnelerin internet|mikro/,
        course: /gomulu|nesnelerin internet|mikroislem/,
        content: /gomulu sistem|mikrodenetleyici|mikrokontrol/,
        pub: /embedded|gomulu|internet of things|nesnelerin internet|(?<![a-z])iot(?![a-z])|microcontroller|mikrodenetleyici/,
    },
    {
        name: "Optimizasyon",
        question: /optimizasyon|eniyileme|sezgisel/,
        area: /optimizasyon|eniyileme|sezgisel/,
        course: /optimizasyon/,
        content: /optimizasyon|sezgisel/,
        pub: /optimi[sz]|eniyile|heuristic|sezgisel|genetic algorithm|genetik algoritma|swarm|suru/,
    },
    // Sadece ders sorularında kullanılan konular (hocaların AVESİS alanlarında karşılığı yok)
    { name: "Programlama", question: /programla/, course: /programla/ },
    {
        name: "Matematik",
        question: /matematik/,
        course: /matemat|lineer cebir|diferansiyel|sayisal analiz|olasilik|ayrik islemsel/,
    },
    { name: "Web / internet programlama", question: /(?<![a-z])web(?![a-z])|internet programla|internet teknoloj/, course: /internet (programla|teknoloj)|(?<![a-z])web(?![a-z])/, content: /web tabanli|web uygulama|web programla|web tasarim/, pub: /(?<![a-z])web(?![a-z])/ },
    { name: "Elektronik ve donanım", question: /elektronik|donanim/, course: /elektronik|devre|mikroislem|bilgisayar mimari/ },
];

/**
 * Soruda geçen konuyu seçer. field: konunun bu soru türünde kullanılabilmesi için dolu olması gereken alan.
 * Birden fazla konu geçerse ("görüntü işleme alanındaki yapay zekâ ..." gibi; soru yeniden yazılırken önceki konu
 * eklenebiliyor) geniş "Yapay zekâ" yerine daha özel konu, o da birden fazlaysa soruda önce geçen seçilir.
 */
export function pickTopic(q: string, field: "area" | "course" | "pub"): Topic | undefined {
    const found = TOPICS.filter((t) => t[field]).map((t) => ({ t, at: q.search(t.question) })).filter((x) => x.at >= 0);
    const specific = found.filter((x) => x.t.name !== BROAD);
    return (specific.length > 0 ? specific : found).sort((a, b) => a.at - b.at)[0]?.t;
}