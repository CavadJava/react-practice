// arxitektura kursunun öyrənmə yolu — public/content/arxitektura/00-oyrenme-yolu.md
// §2 "Bu səviyyədəsən əgər..." cədvəli və §3 Fəza 0 oxu sırası əsasında.
// Middle/Senior budaqları hələ yazılmayıb (📋), ona görə onların fayl siyahısı yoxdur.
const A = 'arxitektura/';

const faza0 = [
  { path: A + '01-esas-anlayislar', title: 'Şəhər Planlaşdırması analogiyası və əsas lüğət' },
  { path: A + '02-giris-ve-tarixce', title: 'Arxitekturanın tarixçəsi' },
  { path: A + '03-istifade-saheleri', title: 'Nə vaxt hansı arxitektura' },
  { path: A + '04-arxitektura-prinsipleri', title: 'SOLID, DRY, KISS, YAGNI' },
  { path: A + '05-core-keywords/layered-vs-hexagonal-vs-clean', title: 'Layered vs Hexagonal vs Clean' },
  { path: A + '05-core-keywords/monolith-vs-microservices', title: 'Monolith vs Microservices' },
  { path: A + '05-core-keywords/sync-vs-async-communication', title: 'Sync vs Async' },
  { path: A + '05-core-keywords/event-driven-architecture', title: 'Event-driven architecture' },
  { path: A + '05-core-keywords/message-queue-vs-pubsub', title: 'Message queue vs Pub/Sub' },
  { path: A + '05-core-keywords/cqrs', title: 'CQRS' },
  { path: A + '05-core-keywords/api-contract-versioning', title: 'API kontraktı və versiyalama' },
  { path: A + '05-core-keywords/idempotency', title: 'Idempotency' },
  { path: A + '05-core-keywords/caching-strategies', title: 'Caching strategiyaları' },
  { path: A + '05-core-keywords/load-balancing', title: 'Load balancing' },
  { path: A + '05-core-keywords/service-discovery', title: 'Service discovery' },
  { path: A + '05-core-keywords/circuit-breaker-resilience', title: 'Circuit breaker və resilience' },
  { path: A + '05-core-keywords/cap-theorem-consistency', title: 'CAP teoremi və consistency' },
  { path: A + '05-core-keywords/observability-basics', title: 'Observability əsasları' },
];

const middleFiles = [
  { path: A + 'middle/01-distributed-monolith', title: 'Distributed monolith' },
  { path: A + 'middle/02-cascading-failure', title: 'Cascading failure və thread pool tükənməsi' },
  { path: A + 'middle/03-cap-partition-qarsiliq', title: 'CAP — partition zamanı qərar' },
  { path: A + 'middle/04-idempotency-key-implementasiya', title: 'Idempotency-key implementasiyası' },
  { path: A + 'middle/05-kok-sebeb-analizi', title: 'Kök səbəb analizi' },
  { path: A + 'middle/06-layered-vs-hexagonal-qerari', title: 'Layered vs Hexagonal — qərar' },
];

const seniorFiles = [
  { path: A + 'senior/01-geri-donme-maliyyeti', title: 'Geri dönmə maliyyəti və ADR' },
  { path: A + 'senior/02-servis-serhedleri-ddd', title: 'Servis sərhədləri — domen və komanda' },
  { path: A + 'senior/03-tunable-consistency', title: 'Tunable consistency' },
  { path: A + 'senior/04-idempotency-db-constraint', title: 'Idempotency — DB constraint və standart' },
  { path: A + 'senior/05-overengineering-tarazligi', title: 'Over- və under-engineering tarazlığı' },
  { path: A + 'senior/06-problem-sinfinin-qarshisi', title: 'Problem sinfinin qarşısının alınması' },
];


export const roadmap = {
  course: 'arxitektura',
  intro: 'Səviyyəni seç — sağda o səviyyənin bacarıqlarını və ona çatmaq üçün oxuyacağın dərsləri görürsən.',
  levels: [
    {
      id: 'sifir',
      title: 'Sıfır',
      icon: '⚪',
      skills: [
        '"Arxitektura qərarı" ilə "fərdi kod sətri səhvi" arasındakı çəki fərqini görmürsən.',
        'Frontend/backend/mobile sözlərini eşitmisən, amma "client", "server", "API", "endpoint" terminlərini dəqiq ayıra bilmirsən.',
        'Monolith və microservices sözlərini eşitmisən, amma heç birini seçmək üçün bir meyar sadalaya bilmirsən.',
        'SOLID hərflərinin nəyi ifadə etdiyini xatırlamırsan.',
        'Sync və async çağırış arasındakı fərqi konkret nümunə ilə göstərə bilmirsən.',
      ],
      stage: faza0,
      stageTitle: 'Başlanğıc — ön şərt yoxdur, Fəza 0-dan başla',
      lab: null,
    },
    {
      id: 'junior',
      title: 'Junior',
      icon: '🟢',
      skills: [
        '"Şəhər Planlaşdırması" analogiyasının əsas sətirlərini (backend/frontend/mobile/API/monolith/microservices) öz sözlərinlə izah edirsən.',
        'Coupling və cohesion nədir, "aşağı coupling + yüksək cohesion" düsturunu bilirsən.',
        'SOLID-in 5 hərfini sadalaya, heç olmasa Single Responsibility və Open/Closed-u konkret kod nümunəsi ilə göstərə bilirsən.',
        'Layered architecture-in nə olduğunu bilirsən, amma Hexagonal/Clean ilə fərqini dərinləşdirə bilmirsən.',
        'Cache invalidation-un niyə çətin bir məsələ sayıldığını eşitmisən, amma özün tətbiq etməmisən.',
        'Problemi görəndə simptomu aradan qaldırırsan (məs. timeout-u artırırsan), kök səbəbi hələ sistemli axtarmırsan.',
      ],
      stage: faza0,
      stageTitle: 'Junior-a çatmaq üçün — Fəza 0 (ortaq təməl)',
      lab: null,
    },
    {
      id: 'middle',
      title: 'Middle',
      icon: '🟡',
      skills: [
        'Layered/Hexagonal/Clean arasında seçimi domenin mürəkkəbliyinə görə əsaslandıra bilirsən.',
        'Monolith-i nə vaxt saxlamaq, nə vaxt microservices-ə keçmək lazım olduğunu (komanda ölçüsü, Conway\'s Law) izah edir, "distributed monolith" tələsini tanıyırsan.',
        'Sync zəncirdə cascading failure-ın necə (thread pool exhaustion) yarandığını addım-addım izah edir, kritik/qeyri-kritik yol ayrımını aparırsan.',
        'CAP teoremini "3-dən 2-sini seç" səhvi olmadan izah edir, Partition-un qaçılmaz olduğunu bilirsən.',
        'Idempotency-key pattern-ini tətbiq etmisən (heç olmasa in-memory səviyyədə).',
        'Kök səbəbi tapıb düzəldirsən, amma "bu problem sinfi bir daha yaranmasın" sualını hələ sistemli vermirsən.',
      ],
      stage: middleFiles,
      stageTitle: 'Middle-a çatmaq üçün — Fəza 0-ın dərin dərsləri (Middle budağının öz dərsləri hələ yazılmayıb)',
      lab: null,
    },
    {
      id: 'senior',
      title: 'Senior',
      icon: '🔴',
      skills: [
        'Hər PR-da "bu qərar neçə yerə təsir edir, geri dönmək nə qədərə başa gələcək?" sualını avtomatik verirsən.',
        'Servis sərhədlərini domenə və komanda ölçüsünə uyğun çəkir, lazım gələrsə şüurlu şəkildə geri (monolith-ə yaxın) addım atmaqdan çəkinmirsən.',
        'Bütöv sistemə tək CAP qərarı vermək əvəzinə, data-nın hər parçasına tunable/per-data consistency tətbiq edirsən.',
        'Idempotency-ni DB unique constraint + eyni tranzaksiya səviyyəsində, komanda standartı kimi qurursan.',
        'Over-engineering və under-engineering arasındakı tarazlığı "layihənin hazırkı ölçüsü/sürəti" meyarı ilə şüurlu seçir və sənədləşdirirsən.',
        'Problem sinfinin bir daha yaranmaması üçün sistem/qayda (contract-first inkişaf, chaos test, event-based invalidation) qurursan.',
      ],
      stage: seniorFiles,
      stageTitle: 'Senior-a çatmaq üçün — Senior dərsləri',
      lab: null,
    },
  ],
};
