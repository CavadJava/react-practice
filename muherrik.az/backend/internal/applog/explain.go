package applog

import (
	"regexp"
	"strings"
)

// Explanation: what happened, why it happens, what to do — in Azerbaijani for the admin page.
type Explanation struct {
	Title    string `json:"title"`
	Cause    string `json:"cause"`
	Fix      string `json:"fix"`
	Category string `json:"category"` // db | code | infra | storage | auth | client | other
	Severity string `json:"severity"` // high | medium | low
}

type rule struct {
	re *regexp.Regexp
	ex Explanation
}

var rules = []rule{
	// --- code bugs in SQL ---
	{regexp.MustCompile(`SQLSTATE 42883|operator does not exist`), Explanation{"SQL sorğusunda tip uyğunsuzluğu",
		"Kodda eyni parametr həm rəqəm, həm mətn kimi istifadə olunub (məs. bigint = text). Bu, proqram xətasıdır — istifadəçinin günahı deyil.",
		"Mənbə faylda sorğunu tapın və parametrə açıq tip verin ($1::bigint və ya $1::text). Düzəldənə qədər bu funksiya işləmir.", "code", "high"}},
	{regexp.MustCompile(`SQLSTATE 42P08|inconsistent types deduced`), Explanation{"SQL parametrinin tipi müəyyən edilə bilmir",
		"Eyni $N parametri sorğunun fərqli yerlərində fərqli tiplərlə işlənib — Postgres hansını seçəcəyini bilmir.",
		"Sorğuda parametrə açıq tip yazın ($3::varchar kimi).", "code", "high"}},
	{regexp.MustCompile(`SQLSTATE 42703|column .* does not exist`), Explanation{"Bazada sütun yoxdur",
		"Kod yeni sütundan istifadə edir, amma bu bazaya uyğun migration tətbiq olunmayıb.",
		"db/migrations qovluğundakı çatışmayan migration-ları bu bazaya tətbiq edin (psql -f …).", "db", "high"}},
	{regexp.MustCompile(`SQLSTATE 42P01|relation .* does not exist`), Explanation{"Bazada cədvəl yoxdur",
		"Yeni funksiyanın cədvəli yaradılmayıb — migration tətbiq olunmayıb.",
		"Çatışmayan migration-ı tətbiq edin. Production-da da bütün migration-ların tətbiq olunduğunu yoxlayın.", "db", "high"}},
	{regexp.MustCompile(`SQLSTATE 42601|syntax error at or near`), Explanation{"SQL sintaksis xətası",
		"Sorğu mətnində səhv var (yazı xətası, artıq vergül və s.).", "Mənbə fayldakı sorğunu düzəldin.", "code", "high"}},
	{regexp.MustCompile(`SQLSTATE 23505|duplicate key`), Explanation{"Təkrar qeyd (unikal məhdudiyyət)",
		"Artıq mövcud olan unikal dəyəri (telefon, e-poçt, kod və s.) yenidən yazmaq cəhdi. Çox vaxt eyni düymənin iki dəfə basılması və ya paralel sorğudur.",
		"Tək-tük olarsa normaldır. Tez-tez təkrarlanırsa, kodda ON CONFLICT və ya əvvəlcədən yoxlama əlavə edin.", "db", "low"}},
	{regexp.MustCompile(`SQLSTATE 23503|foreign key`), Explanation{"Əlaqəli qeyd tapılmadı və ya hələ istifadə olunur",
		"Silinmiş/olmayan obyektə istinad edilir (məs. olmayan marka/model) və ya silinən qeydə başqa cədvəllər bağlıdır.",
		"Göndərilən ID-lərin mövcud olduğunu yoxlayın; silmə üçün ON DELETE CASCADE və ya əvvəl asılı qeydləri silin.", "db", "medium"}},
	{regexp.MustCompile(`SQLSTATE 23502|null value in column`), Explanation{"Məcburi sahə boş göndərilib",
		"Bazada NOT NULL olan sütuna boş dəyər yazılmağa çalışılıb — validasiya bu halı tutmayıb.", "Handler-də həmin sahə üçün validasiya əlavə edin.", "code", "medium"}},
	{regexp.MustCompile(`SQLSTATE 22P02|invalid input syntax`), Explanation{"Yanlış formatlı dəyər",
		"Rəqəm/tarix/UUID gözlənilən yerə uyğunsuz mətn gəlib (çox vaxt URL-də və ya formada səhv dəyər).", "Girişi bazaya göndərməzdən əvvəl yoxlayın.", "code", "low"}},
	{regexp.MustCompile(`SQLSTATE 22003|out of range`), Explanation{"Rəqəm həddən böyükdür",
		"Sütunun tutumundan böyük rəqəm yazılmağa çalışılıb (məs. qiymət, yürüş).", "Formada maksimum dəyər məhdudiyyəti qoyun.", "code", "low"}},
	{regexp.MustCompile(`no rows in result set`), Explanation{"Qeyd tapılmadı",
		"Sorğu nəticə qaytarmadı — obyekt silinib və ya ID səhvdir. Kod bu halı xəta kimi qəbul edir.", "Bu hal gözləniləndirsə, kodda pgx.ErrNoRows-u ayrıca emal edin (404).", "code", "low"}},

	// --- infrastructure ---
	{regexp.MustCompile(`connection refused|dial tcp|no such host|failed to connect|server closed the connection|too many clients|pool closed`), Explanation{"Xidmətə qoşulmaq alınmadı",
		"Baza və ya xarici xidmət (identity, S3) əlçatmaz idi: söndürülüb, şəbəkə problemi və ya bağlantı limiti dolub.",
		"Xidmətin işlədiyini və şəbəkəni yoxlayın. Bir anlıq olubsa və təkrarlanmırsa, narahatlıq yoxdur.", "infra", "high"}},
	{regexp.MustCompile(`context canceled|SQLSTATE 57014|canceling statement`), Explanation{"Sorğu yarımçıq kəsildi",
		"İstifadəçi səhifəni bağlayıb/yeniləyib və ya sorğu çox uzun çəkdiyi üçün dayandırılıb.",
		"Tək-tük olarsa normaldır. Çoxdursa, yavaş sorğulara indeks əlavə edin.", "client", "low"}},
	{regexp.MustCompile(`deadline exceeded|timeout|Client.Timeout`), Explanation{"Vaxt bitdi (timeout)",
		"Xarici xidmət (identity, S3) və ya baza vaxtında cavab vermədi.", "Xidmətin yükünü/şəbəkəni yoxlayın; tez-tez olarsa timeout-u artırın.", "infra", "medium"}},

	// --- storage (S3) ---
	{regexp.MustCompile(`AccessDenied|InvalidAccessKeyId|SignatureDoesNotMatch`), Explanation{"S3 icazə xətası",
		"AWS açarları səhvdir, müddəti bitib və ya bu bucket/qovluğa yazma icazəsi yoxdur.",
		".env-dəki AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY və IAM siyasətini yoxlayın.", "storage", "high"}},
	{regexp.MustCompile(`NoSuchBucket`), Explanation{"S3 bucket tapılmadı", "S3_BUCKET adı səhvdir və ya region uyğun deyil.", "S3_BUCKET və AWS_REGION dəyərlərini yoxlayın.", "storage", "high"}},
	{regexp.MustCompile(`RequestTimeTooSkewed`), Explanation{"Server saatı səhvdir", "Serverin saatı AWS-dən 15 dəqiqədən çox fərqlənir.", "Serverdə NTP vaxt sinxronizasiyasını yandırın.", "infra", "high"}},
	{regexp.MustCompile(`(?i)photos not deleted|s3 delete`), Explanation{"Köhnə şəkillər S3-dən silinmədi",
		"Elandan çıxarılan şəkilləri silmək alınmadı — S3 icazəsi və ya şəbəkə problemi. Sayt işləyir, sadəcə artıq fayl qalır.", "S3 icazələrini yoxlayın; artıq faylları sonra təmizləmək olar.", "storage", "low"}},

	// --- auth / identity ---
	{regexp.MustCompile(`(?i)identity`), Explanation{"Teslahubs ID (identity) xidməti ilə problem",
		"Giriş/qeydiyyat zamanı identity.myteslahubs.com cavab vermədi və ya tokeni qəbul etmədi.", "identity xidmətinin işlədiyini və IDENTITY_URL / PRODUCT_ID dəyərlərini yoxlayın.", "auth", "high"}},
	{regexp.MustCompile(`(?i)session lookup`), Explanation{"Sessiya yoxlanıla bilmədi", "İstifadəçinin sessiyasını bazadan oxumaq alınmadı (adətən baza problemi).", "Bazanın vəziyyətini yoxlayın.", "db", "medium"}},

	// --- app level ---
	{regexp.MustCompile(`^panic`), Explanation{"Proqram çökdü (panic)",
		"Kodda gözlənilməz hal: nil göstərici, massivdən kənara çıxma və s. Sorğu 500 ilə bitdi, server isə işləməyə davam edir.",
		"Detallardakı stack-ə baxın — ilk “internal/…” sətri xətanın yeridir.", "code", "high"}},
	{regexp.MustCompile(`^http 5xx`), Explanation{"İstifadəçiyə “server xətası” qaytarıldı",
		"Bu ünvana sorğu 500-lük status ilə bitdi. Əsas səbəb adətən eyni anda qeydə alınmış digər ERROR yazısıdır.",
		"Eyni vaxtda baş verən digər problemlərə baxın (vaxta görə).", "code", "medium"}},
	{regexp.MustCompile(`cannot unmarshal|invalid character`), Explanation{"Yanlış JSON", "Xarici xidmətdən və ya brauzerdən gözlənilməyən formatda məlumat gəlib.", "Göndərilən məlumatın formatını yoxlayın.", "client", "low"}},
	{regexp.MustCompile(`(?i)telegram`), Explanation{"Telegram bildirişi göndərilmədi", "Bot tokeni səhvdir və ya Telegram API əlçatmazdır.", "TELEGRAM_BOT_TOKEN-i yoxlayın.", "infra", "low"}},
	{regexp.MustCompile(`applog: write failed`), Explanation{"Loglar bazaya yazılmadı", "app_logs cədvəlinə yazmaq alınmadı (migration yoxdur və ya baza problemi).", "020_app_logs.sql migration-ını tətbiq edin.", "db", "medium"}},
}

// Explain picks the first matching rule; unknown problems get a generic explanation built from the message.
func Explain(level, msg, err, source string) Explanation {
	text := msg + " " + err
	for _, r := range rules {
		if r.re.MatchString(text) {
			return r.ex
		}
	}
	sev := "medium"
	if strings.EqualFold(level, "WARN") {
		sev = "low"
	}
	where := ""
	if source != "" {
		where = " Yaranma yeri: " + source + "."
	}
	return Explanation{
		Title:    "Naməlum problem: " + msg,
		Cause:    "Bu xəta növü üçün hazır izah yoxdur." + where,
		Fix:      "Xəta mətninə və mənbə fayla baxın. Tez-tez təkrarlanırsa, proqramçıya göndərin.",
		Category: "other", Severity: sev,
	}
}
