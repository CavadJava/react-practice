/*!
 * kub-search.js — free-text property search assistant (EvAxtar).
 * Parses "Yasamalda 3 otaqlı, 200 minə qədər" into filters, suggests phrases while
 * typing, and renders a filter panel + results fetched through our API
 * (sources: arenda.az, tap.az — translated by arendaParams / tapParams).
 *   CLI:      node kub-search.js "2 otaqlı kirayə ucuz"
 *   Browser:  <script src="kub-search.js"></script>
 *             KubSearch.attach('#q', { results: '#results', api: '' })
 */
(function (root) {
  'use strict';


  var TYPE_NAMES = {
    menzil: 'Mənzillər', ev: 'Evlər/Villalar, Bağlar', ofis: 'Ofislər',
    qaraj: 'Qarajlar', torpaq: 'Torpaq', obyekt: 'Obyektlər',
  };


  // More specific keywords first.
  var TYPE_KW = [
    ['heyet evi', 'ev'], ['villa', 'ev'], ['bag evi', 'ev'], ['bag', 'ev'], ['xususi ev', 'ev'],
    ['ofis', 'ofis'], ['office', 'ofis'], ['qaraj', 'qaraj'], ['garaj', 'qaraj'],
    ['torpaq', 'torpaq'], ['sot', 'torpaq'], ['obyekt', 'obyekt'], ['magaza', 'obyekt'],
    ['menzil', 'menzil'], ['bina', 'menzil'], ['kvartira', 'menzil'], ['otaq', 'menzil'], ['ev', 'menzil'],
  ];

  // Baku districts & metro stations. Matched by stem, so
  // Azerbaijani case suffixes work: "yasamalda", "nərimanovdan", "28 mayın".
  // Place dictionaries used to recognise locations in free text (ids are internal keys).
  var REGIONS = { 'Yasamal': 56, 'Nəsimi': 190, 'Nərimanov': 10, 'Səbail': 12, 'Xətai': 16, 'Binəqədi': 58,
    'Nizami': 11, 'Suraxanı': 14, 'Sabunçu': 13, 'Qaradağ': 57, 'Xəzər': 15, 'Pirallahı': 249, 'Abşeron': 197 };
  var METRO_IDS = { '20 Yanvar': 5, '28 May': 8, '8 Noyabr': 64, 'Avtovağzal': 24, 'Azadlıq': 6, 'Bakmil': 63,
    'Cəfər Cabbarlı': 62, 'Dərnəgül': 61, 'Elmlər Akademiyası': 34, 'Elmlər': 34, 'Əhmədli': 51, 'Gənclik': 2,
    'Həzi Aslanov': 33, 'Xalqlar Dostluğu': 54, 'İçərişəhər': 37, 'İçəri Şəhər': 37, 'İnşaatçılar': 7,
    'Koroğlu': 4, 'Qara Qarayev': 52, 'Memar Əcəmi': 59, 'Neftçilər': 53, 'Nəriman Nərimanov': 1, 'Nərimanov': 1,
    'Nəsimi': 60, 'Nizami': 35, 'Sahil': 38, 'Xətai': 36, 'Ulduz': 3 };
  // Settlements (qəsəbə), landmarks (nişangah) and cities, used for recognition.
  var SETTLEMENTS = {"1-ci mikrorayon": 123, "20-ci sahə": 48, "28 may": 309, "2-ci mikrorayon": 124, "3-cü mikrorayon": 125, "4-cü mikrorayon": 126, "5-ci mikrorayon": 127, "6-cı mikrorayon": 128, "7-ci mikrorayon": 129, "8-ci kilometr": 74, "8-ci mikrorayon": 130, "9-cu mikrorayon": 131, "Ağ şəhər": 308, "Alatava": 73, "Albalı": 310, "Atyalı": 311, "Badamdar": 46, "Bahar": 260, "Bakıxanov": 69, "Balaxanı": 243, "Bayıl": 49, "Bibi Heybət": 47, "Biləcəri": 17, "Bilgəh": 118, "Binə": 79, "Binəqədi": 18, "Böyükşor": 68, "Buzovna": 117, "Bülbülə": 244, "Ceyildağ": 261, "Ceyranbatan": 254, "Çiçək": 65, "Çilov": 251, "Dədə Qorqud": 262, "Digah": 255, "Dübəndi": 97, "Əhmədli": 100, "Ələt": 24, "Əmircan": 72, "Fatmayı": 116, "Goradil": 256, "Görədil": 194, "Günəşli": 91, "Gürgən": 252, "Güzdək": 253, "Heybət": 263, "Həzi Aslanov": 99, "Hökməli": 50, "Hövsan": 93, "Xaşaxuna": 304, "Xocəsən": 9, "Xutor": 104, "İçəri şəhər": 264, "Keşlə": 105, "Kirov": 66, "Korgöz": 265, "Kotal": 266, "Köhnə Corat": 115, "Köhnə Günəşli": 200, "Kubinka": 70, "Kürdəxanı": 120, "Qala": 95, "Qara şəhər": 301, "Qaraçuxur": 75, "Qaradağ": 269, "Qarakosa": 270, "Qızıldaş": 271, "Qobu": 258, "Qobustan": 45, "Lökbatan": 20, "M.Ə.Rəsulzadə": 19, "Masazır": 198, "Massiv A": 81, "Massiv B": 82, "Massiv D": 85, "Massiv G": 84, "Massiv V": 83, "Maştağa": 122, "Mehdiabad": 112, "Məhəmmədli": 257, "Mərdəkan": 109, "Montin": 267, "Müşviqabad": 98, "Nardaran": 119, "Neft Daşları": 250, "Novxanı": 113, "Nübar": 307, "NZS": 233, "Papanin": 306, "Pirallahı": 305, "Pirəkəşkül": 241, "Pirsaat": 268, "Pirşağı": 121, "Puta": 22, "Ramana": 76, "Sabunçu": 86, "Sahil": 21, "Saray": 111, "Savalan": 234, "Səngəçal": 23, "Sulutəpə": 64, "Suraxanı": 87, "Şağan": 108, "Şərq": 80, "Şıxlar": 272, "Şıxov": 302, "Şimal DRES": 107, "Şonqar": 273, "Şubani": 71, "Şuşa": 303, "Şüvəlan": 110, "Türkən": 94, "Ümid": 274, "Yasamal": 103, "Yeni Balaxanı": 242, "Yeni Corat": 114, "Yeni Günəşli": 92, "Yeni Ramana": 77, "Yeni Suraxanı": 88, "Yeni Yasamal": 102, "Zabrat": 78, "Zağulba": 106, "Zığ": 89, "Zirə": 96};
  var LANDMARKS = {"28 Mall": 301, "Absheron Marriott otel": 304, "ABŞ səfirliyi": 303, "ADA universiteti": 305, "AF Business House": 306, "AGA Business Center": 307, "Ağ şəhər": 246, "Axundov bağı": 30, "AMAY": 308, "Ambassador otel": 309, "ANS": 310, "Araz kinoteatrı": 311, "ATV": 312, "Aviasiya Akademiyası": 313, "Avropa otel": 314, "Aygun City": 315, "Ayna Sultanova heykəli": 31, "Azadlıq meydanı": 182, "Azərbaycan Dillər Universiteti": 159, "Azərbaycan kinoteatrı": 173, "Azərbaycan turizm institutu": 162, "Azneft meydanı": 174, "AZTV": 316, "Babək Plaza": 317, "Bakı Asiya Universiteti": 166, "Bakı Dövlət Universiteti": 164, "Bakı Musiqi Akademiyası": 163, "Bakı Slavyan Universiteti": 165, "Bakı univermağı": 318, "Bayıl parkı": 156, "Beşmərtəbə": 168, "Binə ticarət mərkəzi": 319, "Botanika bağı": 157, "Bridge Plaza": 320, "C.Cabbarlı heykəli": 321, "Caspian Plaza": 322, "Caspian Shopping Center": 323, "Cavanşir körpüsü": 180, "Crystal Plaza": 325, "Çıraq Plaza": 324, "Dağüstü parkı": 153, "Daxili İşlər Nazirliyi": 327, "Dalğa Plaza": 326, "Dədə Qorqud parkı": 328, "Dəmirçi Plaza": 329, "Dənizkənarı Milli park": 330, "Dostluq kinoteatrı": 176, "Dövlət İdarəçilik Akademiyası": 146, "Dövlət Statistika Komitəsi": 170, "Dövlət Statistika Komitəsini": 247, "Ekologiya və Təbii Sərvətlər Nazirliyi": 331, "Elit ticarət mərkəzi": 332, "Energetika Nazirliyi": 333, "Ədliyyə Nazirliyi": 388, "Əmək və Əhalinin Sosial Müdafiəsi Nazirliyi": 389, "Fairmont otel": 334, "Fəvvarələr meydanı": 337, "Fontanlar bağı": 151, "Four Seasons otel": 335, "Fövqəladə Hallar Nazirliyi": 336, "Gənclər və İdman Nazirliyi": 338, "Heydər Əliyev Mərkəzi": 340, "Heydər Əliyev Sarayı": 339, "Hərbi Hospital": 343, "Hilton otel": 341, "Hüseyn Cavid parkı": 29, "Hyatt Regency": 342, "Xalça Muzeyi": 193, "Xarici İşlər Nazirliyi": 383, "Xəqani ticarət mərkəzi": 384, "Xəzər Universiteti": 385, "ISR Plaza": 347, "İctimai tv": 344, "İçəri Şəhər": 172, "İdman kompleksi": 171, "İqsadiyyat Universiteti": 143, "İqtisadi İnkişaf Nazirliyi": 346, "İncəsənət və Mədəniyyət Un.": 144, "İnşaat Universiteti": 345, "İzmir parkı": 138, "Keşlə bazarı": 196, "Koala parkı": 25, "Kooperasiya Universiteti": 348, "Qafqaz Resort otel": 366, "Qafqaz Universiteti": 367, "Qələbə dairəsi": 368, "Qərb Universiteti": 369, "Qış parkı": 152, "Qubernator parkı": 150, "Landmark": 349, "Lider tv": 350, "M.Ə.Sabir parkı": 27, "M.Hüseynzadə parkı": 137, "Maliyyə Nazirliyi": 351, "Malokan bağı": 155, "Megafun": 390, "Memarlıq və İnşaat Universiteti": 141, "Metropark": 352, "Mərkəzi Univermaq": 167, "Milli Konservatoriya": 161, "Montin adına park": 353, "Montin bazarı": 132, "Moskva univermağı": 354, "Musabəyov parkı": 357, "Müdafiə Sənayesi Nazirliyi": 355, "Nargiz ticarət mərkəzi": 358, "Neapol dairəsi": 178, "Neft Akademiyası": 139, "Neftçi bazası": 187, "Nəqliyyat Nazirliyi": 359, "Nəriman Nərimanov parkı": 26, "Nərimanov heykəli": 32, "Nəsimi bazarı": 189, "Nəsimi heykəli": 360, "Nizami kinoteatrı": 175, "Odlar Yurdu Universiteti": 361, "Olimpia Stadionu": 362, "Park Bulvar": 363, "Park Inn": 364, "Park Zorge": 133, "Pedaqoji Universiteti": 145, "Port Baku": 365, "Prezident parkı": 148, "Puşkin parkı": 302, "Rabitə və Yüksək Texnologiyalar Nazirliyi": 370, "Respublika stadionu": 191, "Rəssamlıq Akademiyası": 160, "Rusiya səfirliyi": 177, "Sahil bağı": 154, "Sevil Qazıyeva parkı": 134, "Sevinc kinoteatrı": 371, "Sədərək ticarət mərkəzi": 373, "Səhiyyə Nazirliyi": 374, "Səməd Vurğun parkı": 28, "Sirk": 183, "Sovetski": 169, "Space TV": 181, "Şəfa stadionu": 185, "Şəhidlər xiyabanı": 184, "Şəlalə parkı": 147, "Şərq Bazarı": 375, "Şüvəlan ticarət mərkəzi": 372, "Texniki Universiteti": 140, "Təfəkkür Universiteti": 378, "Təhsil Nazirliyi": 192, "Təzə bazar": 379, "Tibb Universiteti": 142, "TQDK": 186, "Tofiq Bəhramov stadionu": 376, "Türkiyə səfirliyi": 377, "Ukrayna dairəsi": 179, "Vergilər Nazirliyi": 380, "Vətən kinoteatrı": 381, "World Business Center": 382, "Yasamal bazarı": 188, "Yasamal parkı": 386, "Yaşıl bazar": 387, "Zabitlər parkı": 135, "Zərifə Əliyeva adına park": 158, "Zoopark": 136};
  var CITIES = {"Ağcəbədi": 81, "Ağdam": 82, "Ağdaş": 83, "Ağstafa": 30, "Ağsu": 75, "Astara": 11, "Bakı/Abşeron": 1, "Balakən": 76, "Beyləqan": 17, "Bərdə": 18, "Biləsuvar": 84, "Cəbrayıl": 85, "Cəlilabad": 9, "Culfa": 116, "Daşkəsən": 86, "Dəliməmmədli": 87, "Fizuli": 88, "Gədəbəy": 89, "Gəncə": 2, "Goranboy": 90, "Göyçay": 22, "Göygöl": 91, "Göytəpə": 92, "Hacıqabul": 93, "Horadiz": 94, "Xaçmaz": 26, "Xankəndi": 115, "Xırdalan": 34, "Xızı": 41, "Xocavənd": 110, "Xudat": 31, "İmişli": 95, "İsmayıllı": 38, "Kəlbəcər": 96, "Kürdəmir": 77, "Qax": 33, "Qazax": 79, "Qəbələ": 39, "Qobustan": 103, "Quba": 24, "Qubadlı": 104, "Qusar": 25, "Laçın": 97, "Lerik": 98, "Lənkəran": 8, "Liman": 101, "Masallı": 37, "Mingəçevir": 20, "Nabran": 109, "Naftalan": 102, "Naxçıvan": 80, "Neftçala": 7, "Oğuz": 36, "Ordubad": 117, "Saatlı": 14, "Sabirabad": 15, "Salyan": 6, "Samux": 105, "Siyəzən": 106, "Sumqayıt": 3, "Şabran": 28, "Şamaxı": 16, "Şəki": 19, "Şəmkir": 4, "Şirvan": 5, "Şuşa": 107, "Tərtər": 108, "Tovuz": 29, "Yardımlı": 111, "Yevlax": 112, "Zaqatala": 32, "Zəngilan": 113, "Zərdab": 114};
  var DISTRICTS = Object.keys(REGIONS);
  var METROS = Object.keys(METRO_IDS).sort(function (x, y) { return y.length - x.length; });
  var SUFFIX = '(da|de|dan|den|in|un|nin|nun|a|e|ya|ye)?';

  // Vowel harmony: Yasamal-da, Nəsimi-də.
  function locative(w) {
    var v = normalize(w).replace(/[^aeiou]/g, '');
    return /[aiou]$/.test(v) && !/[i]$/.test(v) ? 'da' : (/[ei]$/.test(v) ? 'də' : 'da');
  }

  function sortedKeys(o) { return Object.keys(o).sort(function (x, y) { return y.length - x.length; }); }
  var KINDS = [
    ['metro', METRO_IDS, sortedKeys(METRO_IDS)],
    ['region', REGIONS, sortedKeys(REGIONS)],
    ['settlement', SETTLEMENTS, sortedKeys(SETTLEMENTS)],
    ['landmark', LANDMARKS, sortedKeys(LANDMARKS)],
    ['city', CITIES, sortedKeys(CITIES).filter(function (c) { return c !== 'Bakı/Abşeron'; })],
  ];
  var PARAM = { metro: 'subwayStation', region: 'region', settlement: 'district', landmark: 'orientmark', city: 'city' };
  var KIND_SUFFIX = { metro: ' m.', region: ' r.', settlement: ' qəs.', landmark: '', city: '' };

  function stemRe(name) {
    var stem = normalize(name).replace(/\s*(r|m|qes)\.$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/[qg]/g, '[qg]').replace(/[xh]/g, '[xh]');
    return new RegExp('(^|\\s)' + stem + SUFFIX + '(\\s|$|,)');
  }

  /** Finds every place mentioned: at most one per kind, a name is used only once. */
  function findPlaces(s) {
    var metroHint = /(metro|\sm\.|\sm\s)/.test(s);
    var order = metroHint ? KINDS : [KINDS[1], KINDS[0], KINDS[2], KINDS[3], KINDS[4]];
    var used = {}, out = [];
    order.forEach(function (k) {
      for (var i = 0; i < k[2].length; i++) {
        var name = k[2][i], key = normalize(name).replace(/\s*(r|m)\.$/, '');
        if (key.length < 4 || used[key]) continue;
        if (stemRe(name).test(s)) { used[key] = 1; out.push({ kind: k[0], name: name, id: k[1][name] }); break; }
      }
    });
    return out;
  }

  // Typo tolerance: "gencelik" → Gənclik, "nerimanof" → Nərimanov, "yasamalda" → Yasamal.
  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  function fuzzKey(x) { return normalize(x).replace(/\s*(r|m|qes)\.$/, '').replace(/[qg]/g, 'g').replace(/[xh]/g, 'h').replace(/[^a-z0-9 ]/g, ''); }
  var STRIP = /(da|de|dan|den|nin|nun|in|un|ya|ye|a|e)$/;
  var FUZZ_STOP = /^(otaq|otaqli|menzil|satilir|kiraye|yeni|kohne|tikili|heyet|evi|ofis|torpaq|qaraj|metro|metrosu|ucuz|baha|yaxinliginda|yaninda|qeder|manat|min)$/;
  function fuzzyPlace(s) {
    var words = s.trim().split(/\s+/).filter(function (w) { return w.length >= 4 && !/^\d/.test(w) && !FUZZ_STOP.test(w); });
    var cands = [];
    words.forEach(function (w, i) {
      var base = w.replace(STRIP, '');
      cands.push(w, base);
      if (words[i + 1]) cands.push(w + ' ' + words[i + 1].replace(STRIP, ''));
    });
    var best = null;
    var order = /(metro|\sm\.|\sm\s)/.test(s) ? KINDS : [KINDS[1], KINDS[0], KINDS[2], KINDS[3], KINDS[4]];
    order.forEach(function (k, rank) {
      k[2].forEach(function (name) {
        var key = fuzzKey(name);
        if (key.length < 4) return;
        cands.forEach(function (c) {
          c = fuzzKey(c);
          var max = key.length >= 8 ? 2 : key.length >= 5 ? 1 : 0;
          if (!max) return;
          var d = editDistance(c, key, max);
          if (d <= max && (!best || d < best.d || (d === best.d && rank < best.rank)))
            best = { d: d, rank: rank, place: { kind: k[0], name: name, id: k[1][name], fuzzy: true } };
        });
      });
    });
    return best ? best.place : null;
  }

  function findPlace(s) { var p = findPlaces(s); return p.length ? p[0] : null; }

  var FOLD = { 'ə': 'e', 'ı': 'i', 'ö': 'o', 'ü': 'u', 'ş': 's', 'ç': 'c', 'ğ': 'g' };

  function normalize(s) {
    return String(s).toLocaleLowerCase('az').replace(/[əıöüşçğ]/g, function (c) { return FOLD[c]; })
      .replace(/i̇/g, 'i');
  }

  function has(s, list) {
    for (var i = 0; i < list.length; i++) if (s.indexOf(list[i]) !== -1) return true;
    return false;
  }

  /** Extracts the search intent from text. */
  function parse(q) {
    var s = ' ' + normalize(q) + ' ';
    var r = { deal: 'sale', type: 'menzil', rooms: 0, building: '', sort: '', explicitDeal: false, explicitType: false, place: null, minPrice: 0, maxPrice: 0, minArea: 0, maxArea: 0, minFloor: 0, maxFloor: 0, documents: -1, remake: -1, owner: -1, loan: -1, exceptLast: false, minParcel: 0, maxParcel: 0, places: [] };
    r.places = findPlaces(s);
    if (!r.places.length) { var fz = fuzzyPlace(s); if (fz) r.places = [fz]; }
    r.place = r.places[0] || null;

    if (has(s, ['kiray', 'icare', 'kira ', 'rent', 'аренд'])) { r.deal = 'rent'; r.explicitDeal = true; }
    else if (has(s, ['satil', 'satis', 'almaq', 'alira', 'sale'])) r.explicitDeal = true;

    for (var i = 0; i < TYPE_KW.length; i++) {
      if (s.indexOf(TYPE_KW[i][0]) !== -1) { r.type = TYPE_KW[i][1]; r.explicitType = true; break; }
    }

    var m = s.match(/(\d+)\s*-?\s*(otaq|room|комн)/);
    if (m && +m[1] >= 1) { r.rooms = Math.min(+m[1], 5); r.type = 'menzil'; r.explicitType = true; }

    // Price: "1000 manata qədər", "max 1000", "100-150 min", "200 mindən baha"
    var num = function (n, k) { return Math.round(parseFloat(n.replace(',', '.')) * (k ? 1000 : 1)); };
    var rg = s.match(/(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*(min\w*|k\b)?\s*(azn|manat|₼)?/);
    if (rg && !/otaq/.test(s.slice(s.indexOf(rg[0]) + rg[0].length, s.indexOf(rg[0]) + rg[0].length + 6))) {
      r.minPrice = num(rg[1], rg[3]); r.maxPrice = num(rg[2], rg[3]);
    } else {
      var mx = s.match(/(?:max|maksimum|en cox)?\s*(\d+(?:[.,]\d+)?)\s*(min\w*|k\b)?\s*(azn|manat|₼)?\w*\s*(qeder|-?dek|dek)/) ||
               s.match(/(?:max|maksimum|en cox|budce)\s*(\d+(?:[.,]\d+)?)\s*(min\w*|k\b)?/);
      if (mx) r.maxPrice = num(mx[1], mx[2]);
      var mn = s.match(/(\d+(?:[.,]\d+)?)\s*(min\w*|k\b)?\s*(azn|manat|₼)?\s*(-?dan|-?den|baslay)/) ||
               s.match(/(?:minimum|min)\s+(\d+(?:[.,]\d+)?)\s*(min\w*|k\b)?/);
      if (mn && !/otaq/.test(mn[0])) r.minPrice = num(mn[1], mn[2]);
    }

    // Area: "80 kv", "80 m2", "100 kvadrat", "60-90 m²"
    var ar = s.match(/(\d+)\s*-\s*(\d+)\s*(kv|m2|m²|kvadrat)/);
    if (ar) { r.minArea = +ar[1]; r.maxArea = +ar[2]; }
    else { var a1 = s.match(/(\d+)\s*(kv|m2|m²|kvadrat)/); if (a1) r.minArea = +a1[1]; }
    // Floor: "5-ci mərtəbə", "1-ci mərtəbə olmasın"
    var fl = s.match(/(\d+)\s*-?\s*(ci|cu|cı|cü)?\s*mertebe/);
    if (fl && !/olmasin|deyil/.test(s)) { r.minFloor = +fl[1]; r.maxFloor = +fl[1]; }
    if (/(1|birinci)\s*-?\s*(ci)?\s*mertebe\s*(olmasin|deyil)/.test(s)) r.minFloor = 2;
    if (/(son|sonuncu|axirinci|en ust)\s*mertebe\s*(olmasin|deyil)/.test(s)) r.exceptLast = true;
    var sot = s.match(/(\d+)\s*-\s*(\d+)\s*sot/) ;
    if (sot) { r.minParcel = +sot[1]; r.maxParcel = +sot[2]; }
    else { var s1 = s.match(/(\d+)\s*sot/); if (s1) { r.minParcel = +s1[1]; } }
    if (has(s, ['kupcasiz', 'senedsiz'])) r.documents = 1;
    else if (has(s, ['kupcali', 'kupca', 'cixaris', 'senedli'])) r.documents = 0;
    if (has(s, ['temirsiz', 'duzelmesiz', 'remontsuz', 'qara karkas'])) r.remake = 0;
    else if (has(s, ['temirli', 'duzelmeli', 'remontlu', 'evro temir'])) r.remake = 1;
    if (has(s, ['sahibinden', 'mulkiyyetci', 'vasitecisiz', 'agentsiz'])) r.owner = 0;
    if (has(s, ['kredit', 'ipoteka'])) r.loan = 0;

    if (has(s, ['yeni tikili', 'novostroy', 'yeni bina'])) r.building = 'new';
    else if (has(s, ['kohne', 'sovet'])) r.building = 'old';

    if (has(s, ['ucuz', 'en asagi', 'cheap'])) r.sort = 'price_asc';
    else if (has(s, ['baha', 'luks', 'lux'])) r.sort = 'price_desc';
    else if (has(s, ['son elan', 'yeni elan', 'en yeni'])) r.sort = 'new_first';

    return r;
  }





  var ENTITY = { menzil: 0, ev: 1, qaraj: 2, ofis: 3, torpaq: 4, obyekt: 5 };
  var ROOM_KEYS = ['', 'oneRoom', 'twoRoom', 'threeRoom', 'fourRoom', 'fiveMoreRoom'];

  /** Neutral filter params for the intent (also used for de-duplicating link rows). */
  function params(r, building) {
    var p = [['lang', 'az'], ['purpose', r.deal === 'rent' ? 1 : 0], ['entityType', ENTITY[r.type]], ['groupSimilar', 'true']];
    var city = (r.places || []).filter(function (x) { return x.kind === 'city'; })[0];
    p.push(['city', city ? city.id : 1]);
    (r.places || []).forEach(function (x) { if (x.kind !== 'city') p.push([PARAM[x.kind], x.id]); });
    var rl = r.roomList && r.roomList.length ? r.roomList : (r.rooms ? [r.rooms] : []);
    rl.forEach(function (n) { p.push([ROOM_KEYS[n], 'true']); });
    var b = building != null ? building : r.building;
    if (b) p.push(['buildingType', b === 'new' ? 0 : 1]);
    if (r.minPrice) p.push(['minPrice', r.minPrice]);
    if (r.maxPrice) p.push(['maxPrice', r.maxPrice]);
    if (r.minArea) p.push(['minArea', r.minArea]);
    if (r.maxArea) p.push(['maxArea', r.maxArea]);
    if (r.exceptLast) p.push(['exceptLastFloor', 'true']);
    if (r.minParcel) p.push(['minParcelArea', r.minParcel]);
    if (r.maxParcel) p.push(['maxParcelArea', r.maxParcel]);
    if (r.minFloor) p.push(['minFloor', r.minFloor]);
    if (r.minPrice && r.maxPrice && r.minPrice > r.maxPrice) { var t = r.minPrice; r.minPrice = r.maxPrice; r.maxPrice = t; }
    if (r.maxFloor) p.push(['maxFloor', r.maxFloor]);
    if (r.documents >= 0) p.push(['documentType', r.documents]);
    if (r.remake >= 0) p.push(['remakeType', r.remake]);
    if (r.owner >= 0) p.push(['ownerType', r.owner]);
    if (r.loan >= 0) p.push(['loanType', r.loan]);
    if (r.sort) p.push(['sort', r.sort]);
    return p;
  }

  // arenda.az filter IDs (from its /filtirli-axtaris/ form, 2026-11-28), keyed by visible name.
  var ARENDA = {"city": {"Bakı": 64, "Xırdalan": 98, "Sumqayıt": 100, "Gəncə": 99, "Ağdaş": 59, "Ağstafa": 61, "Ağcabədi": 57, "Ağsu": 62, "Astara": 63, "Ağdam": 58, "Ağdərə": 60, "Balakən": 65, "Bərdə": 67, "Beyləqan": 66, "Biləsuvar": 68, "Cəbrayıl": 86, "Cəlilabad": 101, "Daşkəsən": 102, "Dəliməmmədli": 103, "Fizuli": 104, "Gədəbəy": 105, "Goranboy": 106, "Göyçay": 107, "Göygöl": 108, "Göytəpə": 109, "Hacıqabul": 110, "Horadiz": 111, "İmişli": 112, "İsmayıllı": 113, "Kəlbəcər": 114, "Kürdəmir": 115, "Lənkəran": 117, "Lerik": 118, "Liman": 119, "Laçın": 116, "Masallı": 120, "Mingəçevir": 121, "Naftalan": 122, "Naxçıvan MR": 123, "Neftçala": 124, "Oğuz": 125, "Qax": 126, "Qazax": 127, "Qəbələ": 128, "Qobustan": 129, "Quba": 130, "Qubadlı": 131, "Qusar": 132, "Saatlı": 133, "Sabirabad": 134, "Salyan": 4949, "Şabran": 135, "Şamaxı": 136, "Samux": 137, "Şəki": 138, "Şəmkir": 140, "Şirvan": 141, "Siyazən": 142, "Şuşa": 143, "Tərtər": 144, "Tovuz": 145, "Ucar": 146, "Xaçmaz": 147, "Xaçmaz / Xudat": 148, "Xaçmaz / Nabran": 149, "Xızı": 150, "Xocəvənd": 151, "Yardımlı": 152, "Yevlax": 153, "Zaqatala": 154, "Zəngilan": 155, "Zərdab": 157}, "rayon": {"Abşeron": 97, "Binəqədi": 158, "Nizami": 70, "Nərimanov": 71, "Nəsimi": 72, "Qaradağ": 73, "Sabunçu": 88, "Suraxanı": 159, "Səbail": 160, "Xətai": 91, "Xəzər": 161, "Yasamal": 162, "Pirallahı": 163}, "metro": {"28 May": 42, "20 Yanvar": 46, "Azadlıq": 49, "Avtovağzal": 267, "Bakmil": 55, "Cəfər Cabbarlı": 51, "Dərnəgül": 50, "Elmlər akademiyası": 44, "Əhmədli": 34, "Gənclik": 41, "Həzi Aslanov": 33, "Xətai": 52, "Xalqlar dostluğu": 35, "İçərişəhər": 54, "İnşaatçılar": 45, "Koroğlu": 38, "Qara Qarayev": 37, "Memar Əcəmi": 47, "Memar Əcəmi - 2": 268, "Nəriman Nərimanov": 40, "Nizami": 43, "Neftçilər": 36, "Nəsimi": 48, "Sahil": 53, "Ulduz": 39, "8 Noyabr": 6661, "Xocaəsən": 6710}, "menteqe": {"Masazır": 273, "Aşağı Güzdək": 353, "Saray": 362, "Novxanı": 359, "Mehdiabad": 358, "Fatmayi": 354, "Hökməli": 357, "Goradil": 355, "Güzdək": 356, "Qobu": 360, "Məhəmmədli": 363, "Ceyranbatan qəs.": 364, "Digah": 365, "Pereküşkül": 404, "28 may qəs.": 164, "6-cı mikrorayon": 165, "7-ci mikrorayon": 166, "8-ci mikrorayon": 167, "9-cu mikrorayon": 168, "Biləcəri qəs.": 169, "Binəqədi qəs.": 170, "Çiçək qəs.": 171, "Rəsulzadə qəs.": 172, "Sulutəpə qəs.": 173, "Xocəsən qəs.": 174, "Xutor qəsəbəsi": 863, "Şamaxinka": 1366, "8-ci kilometr": 177, "Keşlə qəs.": 178, "UPD": 179, "Böyükşor qəs.": 181, "Montin qəs.": 182, "1-ci mikrorayon": 187, "2-ci mikrorayon": 186, "3-cü mikrorayon": 188, "4-cü mikrorayon": 189, "5-ci mikrorayon": 190, "Kubinka": 191, "Papanin": 864, "Kimyaçılar şəhərciyi": 865, "Sahil qəs.": 206, "Baş Ələt qəs.": 192, "Ceyildağ qəs.": 193, "Ələt qəs.": 194, "Heybət qəs.": 195, "Korgöz qəs.": 196, "Kotal qəs.": 197, "Lökbatan qəs.": 198, "Müşviqabad qəs.": 199, "Pirsaat qəs.": 200, "Puta qəs.": 201, "Qaradağ qəs.": 202, "Qarakosa qəs.": 203, "Qızıldaş qəs.": 204, "Qobustan qəs.": 205, "Səngəçal qəs.": 207, "Şıxlar qəs.": 208, "Şonqar qəs.": 209, "Şubani qəs.": 210, "Ümid qəs.": 211, "Yeni Ələt qəs.": 212, "Bakıxanov qəs.": 214, "Balaxanı qəs.": 215, "Bilgəh qəs.": 216, "Kürdəxanı qəs.": 217, "Maştağa qəs.": 218, "Nardaran qəs.": 220, "Pirşağı qəs.": 221, "Ramana qəs.": 222, "Sabunçu qəs.": 223, "Yeni Ramana": 224, "Savalan qəs.": 219, "Zabrat qəs.": 225, "Bahar qəs.": 227, "Bülbülə qəs.": 228, "Dədə Qorqud qəs.": 229, "Əmircan qəs.": 230, "Qaraçuxur qəs.": 233, "Suraxanı qəs.": 234, "Yeni Günəşli qəs.": 235, "Yeni Suraxanı qəs.": 236, "Zığ qəs.": 237, "Hövsan qəs.": 366, "20-ci sahə": 239, "Badamdar qəs.": 240, "Qurd Qapısı": 1162, "Bayıl qəs.": 241, "Bibi Heybət qəs.": 242, "Əhmədli": 244, "H.Aslanov qəs.": 245, "Köhnə Günəşli qəs.": 232, "Qara şəhər": 246, "Ağ şəhər": 853, "NZS": 180, "kənd Əhmədli": 1913, "Binə qəs.": 248, "Mərdəkan": 252, "Buzovna": 249, "Dübəndi": 250, "Gürgən": 251, "Qala": 253, "Şağan": 254, "Şimal qres": 255, "Şüvəlan": 256, "Türkan": 257, "Zaqulba": 258, "Zirə": 259, "Alatava": 261, "Yasamal qəs.": 263, "Yeni Yasamal qəs.": 262, "Çilov qəs.": 264, "Pirallahı": 266}, "nisangah": {"28 Mall": 608, "Gənclik Mall": 609, "A.S.Puşkin parkı": 610, "ABŞ səfirliyi": 611, "Absheron Marriott otel": 612, "ADA universiteti": 613, "AF Business House": 614, "AAAF PARK": 3769, "AGA Business Center": 615, "AMAY": 616, "Ambassador otel": 617, "ANS telekanalı": 618, "Araz kinoteatrı": 619, "ATV telekanalı": 620, "Aviasiya Akademiyası Universiteti": 621, "Avropa otel": 622, "Axundov bağı": 623, "Aygun City": 624, "Ayna Sultanova heykəli": 625, "Azadlıq meydanı": 626, "Azneft meydanı": 627, "AZTV telekanalı": 628, "Azərbaycan Dillər Universiteti": 629, "Azərbaycan kinoteatrı": 630, "Azərbaycan Тurizm İnstitutu": 631, "Baku Mall": 3766, "Babək Plaza": 632, "Bakı Asiya Universiteti": 633, "Bakı Dövlət Universiteti": 634, "Bakı Musiqi Akademiyası": 635, "Bakı Slavyan Universiteti": 637, "Bakı univermağı": 638, "Bayıl parkı": 639, "Beşmərtəbə": 640, "Binə ticarət mərkəzi": 641, "Botanika bağı": 642, "Bridge Plaza": 643, "Bulvar": 1924, "C.Cabbarlı heykəli": 644, "Caspian Plaza": 645, "Caspian Shopping Center": 646, "Cavanşir körpüsü": 647, "Çıraq Plaza": 648, "Crystal Plaza": 649, "Ceyranbatan gölü": 3811, "Çin Səfirliyi": 1918, "Dağüstü parkı": 650, "Dalğa Plaza": 651, "Daxili İşlər Nazirliyi": 652, "Dostluq kinoteatrı": 653, "Dövlət İdarəçilik Akademiyası": 654, "Dövlət Statistika Komitəsi": 655, "Dədə Qorqud parkı": 656, "Dəmirçi Plaza": 657, "Dənizkənarı Milli park": 658, "Elmlər Akademiyası": 3771, "Ekologiya və Təbii Sərvətlər Nazirliyi": 659, "Elit ticarət mərkəzi": 660, "Energetika Nazirliyi": 661, "Fairmont otel": 662, "Ədliyyə Nazirliyi": 769, "Əmək və Əhalinin Sosial Müdafiəsi Nazirliyi": 770, "Fontanlar bağı": 663, "Four Seasons otel": 664, "Fransız Səfirliyi": 1921, "Fövqəladə Hallar Nazirliyi": 665, "Fəvvarələr meydanı": 666, "Gənclər və İdman Nazirliyi": 667, "H. Əliyev ad. Saray": 668, "Heydər Əliyev Mərkəzi": 669, "Hilton otel": 670, "Hüseyn Cavid parkı": 671, "Hyatt Regency": 672, "Hərbi Hospital": 674, "Xəzər Universiteti": 603, "Xalça Muzeyi": 759, "Xarici İşlər Nazirliyi": 760, "Xəqani ticarət mərkəzi": 761, "İctimai telekanalı": 675, "İordaniya Səfirliyi": 1923, "İçəri Şəhər": 676, "İdman kompleksi": 677, "İncəsənət və Mədəniyyət Un.": 678, "İnşaat Universiteti": 679, "İqtisadi İnkişaf Nazirliyi": 680, "İran Səfirliyi": 1920, "İqtisadiyyat Universiteti": 681, "İnqlab": 866, "ISR Plaza": 682, "İzmir parkı": 683, "İtaliya Səfirliyi": 1922, "Keşlə bazarı": 684, "Koala parkı": 685, "Kaktus restoranı": 3762, "Kooperasiya Universiteti": 686, "Landmark": 687, "Lider telekanalı": 688, "Leyla Şıxlinskaya xəstəxanası": 3843, "M.Hüseynzadə parkı": 689, "M.Ə.Sabir parkı": 690, "Maliyyə Nazirliyi": 691, "Malokan bağı": 692, "Memarlıq və İnşaat Universiteti": 693, "Metropark": 694, "Milli Konservatoriya": 695, "Dövlət Təhlükəsizlik Nazirliyi": 696, "Montin adına park": 698, "Moskva univermağı": 699, "Müdafiə Sənayesi Nazirliyi": 700, "MUM": 701, "Musabəyov parkı": 702, "Mərkəzi Univermaq": 703, "Monte Kristo restoran": 3764, "Nazlı şadlıq sarayı": 3770, "Nərimanov rayon Məhkəməsi": 4284, "Nargiz ticarət mərkəzi": 704, "Neapol dairəsi": 705, "Neft Akademiyası": 706, "Neftçi bazası": 707, "Nizami kinoteatrı": 708, "Nəqliyyat Nazirliyi": 709, "Nəriman Nərimanov parkı": 710, "Nərimanov heykəli": 711, "Nəsimi bazarı": 712, "Nəsimi heykəli": 713, "Oazis restoran": 3763, "Odlar Yurdu Universiteti": 714, "Olimp": 3760, "Olimpia Stadionu": 715, "Oksford məktəbi": 4691, "Olimpik Star": 3761, "Park Bulvar": 716, "Park Inn": 717, "Park Zorge": 718, "Pedaqoji Universiteti": 719, "Port Baku": 720, "Prezident parkı": 721, "Qafqaz Resort otel": 722, "Qız Qalası": 3768, "Qafqaz Universiteti": 723, "Qış parkı": 724, "Qubernator parkı": 726, "Qələbə dairəsi": 727, "Qərb Universiteti": 728, "Rabitə və Yüksək Texnologiyalar Nazirliyi": 729, "Rusiya səfirliyi": 731, "Rəssamlıq Akademiyası": 732, "Su İdman Kompleksi": 4935, "Sahil bağı": 733, "Sevil Qazıyeva parkı": 734, "Sevinc k/t": 735, "Sirk": 736, "Sea Breeze": 3767, "Sovetski": 737, "Space TV": 738, "Şüvəlan Park ticarət mərkəzi": 739, "Sədərək ticarət mərkəzi": 740, "Şəfa stadionu": 741, "Şəhidlər xiyabanı": 742, "Səhiyyə Nazirliyi": 743, "Şəlalə parkı": 744, "Səməd Vurğun parkı": 745, "Şərq Bazarı": 746, "Texniki Universiteti": 747, "Tibb Universiteti": 748, "Tofiq Bəhramov stadionu": 749, "TQDK": 750, "Türkiyə səfirliyi": 751, "Təfəkkür Universiteti": 752, "Təhsil Nazirliyi": 753, "Təzə bazar": 754, "Ukrayna dairəsi": 755, "Vergilər Nazirliyi": 756, "Vətən kinoteatrı": 757, "Yasamal bazarı": 763, "Yasamal parkı": 764, "Yaşıl bazar": 765, "Yeganə şadlıq sarayı": 3747, "Zabitlər parkı": 766, "Zoopark": 767, "Zərifə Əliyeva adına park": 768, "Zərifə Əliyeva adına Göz klinikası": 3844, "World Business Center": 758, "Novxanı Dalga T/M": 4938, "Abu Petrol Novxanı": 4939, "Bravo Masazır": 4940, "Movida Plaza": 4942, "Ali Məhkəmə": 4943, "Milli Məclis": 4944, "Sərhədçi İdman Kompleksi": 5575, "Güvən Klinikasi": 5576, "Qoşazapravka": 5577, "20 nömrəli məktəb": 5578, "Tennis Akademiyası": 5579, "Milli Bank": 5580, "N.Tusi klinikası": 5581, "Anadolu Türk Liseyi": 5582, "Korrupsiya İdarəsi": 5583, "Atatürk parkı": 5584, "Fresco Market (Xırdalan)": 5585, "Azinko MTK": 5586, "Koroğlu parkı": 5587, "Aygün Mall": 5588, "Çin restoranı": 5589, "Neftçilər xəstəxanası": 5590, "5 nömrəli xəstəxana": 5591, "Bakı kinoteatrı": 5592, "Hökümət evi": 5593, "Lotos Ticarət mərkəzi": 5594, "Dəniz Vağzalı": 5595, "Kukla Teatrı": 5596, "Qızıl Tac restoranı": 5597, "Tərlan restoranı": 5598, "Funda Tibb Mərkəzi": 5599, "Evro Med": 5600, "Leyla Şadliq Evi": 5619, "Megafan": 5620, "Nizami Moll": 5622, "Abşeron Gənclər Şəhərciyi": 5681, "Afrodita şadlıq sarayı": 6178, "Bülbülə şadlıq sarayı": 6179, "Elçin şadlıq sarayı": 6180, "Ay işığı sadlıq sarayı": 6181, "Lido restoran": 6182, "Anadolu restoranı": 6183, "Aura restoranı": 6184, "Neolit": 6185, "Astoriya": 6186, "Təbrik şadlıq sarayı": 6187, "Mübarək şadlıq sarayı": 6188, "Siyaqut şadlıq sarayı": 6189, "Fəridə şadlıq sarayı": 6190, "Mona Liza ş/s": 6191, "Su səsi ş/s": 6192, "Su sonası ş/s": 6193, "Movida Plaza ş/s": 6194, "Sapfir ş/s": 6195, "Niel ş/s": 6196, "Kəmalə Nərmin ş/s": 6197, "Banu Çiçək ş/s": 6198, "Hollivud şadlıq sarayı": 6199, "Badisəba ş/s": 6200, "Aqat ş/s": 6201, "Fidan ş/s": 6202, "Arzu ş/s": 6203, "Şuşa restoranı": 6204, "Nargilə Zığ": 6205, "Çinar restoranı": 6206, "Şam bağı": 6207, "Şəki restoranı Əhməd Rəcəbli": 6208, "Şəki restoranı Badamdar": 6209, "Faxralı restoranı": 6210, "Pitomnik restoranı": 6211, "Mala Praqa Xalqlar": 6212, "Mala Praqa Novxanı yolu": 6213, "Sevən Ürəklər ş/s": 6214, "Cıdır düzü restoranı": 6215, "Badu-Kubə ş.s": 6216, "Firuzə ş/s": 6217, "Ağ saray Biləcəri": 6218, "Elşən palace": 6219, "Grand Opera": 6220, "Arena saray": 6221, "Pluton hall": 6222, "İmperial saray": 6223, "Gilavar ş/s": 6224, "Venera saray": 6225, "Neptun saray": 6226, "Romance palace": 6227, "Nazlı saray": 6228, "Versal palace": 6229, "Al saray": 6230, "Brilyant saray": 6231, "Zirvə şadlıq sarayı": 6232, "Sevinc saray": 6233, "Royal saray": 6234, "Xəzinə palace": 6235, "Golden Rİng": 6237, "BƏM Lido saray": 6238, "İnci saray": 6239, "Çıraq palace": 6240, "Şahənşah saray": 6241, "Sultan saray": 6242, "Simfoniya hall": 6243, "Aysun saray": 6244, "Mega palace": 6245, "Xan saray": 6246, "Sofiya saray": 6247, "Grace hall": 6248, "Platin hall": 6249, "Ballı saray": 6250, "Ümid saray": 6251, "Neapol saray": 6252, "Ülvi şadlıq evi": 6253, "Çingiz plaza": 6254, "Kolizey saray": 6255, "Tərlan saray": 6256, "Kral ş/s": 6257, "Mələk saray": 6258, "Leyla plaza": 6259, "Diva plaza": 6260, "Oğuzxan saray": 6261, "Gənclik saray": 6262, "Mətin saray": 6344, "Karnaval hall": 6345, "Amor saray": 6346, "Real saray": 6347, "Cənnət saray": 6348, "Qızıl Buta saray": 6349, "Oskar saray": 6350, "Lake Palace restoran": 6351, "RAS plaza": 6352, "Planet premium": 6353, "Praqa saray": 6354, "Ayla saray": 6355, "İdeal saray": 6356, "Rich plaza": 6357, "Ərzurum saray": 6358, "Qızıl Qaya saray": 6359, "Sünbül ş.s": 6360, "Pirosmani Restaurant": 6361, "Roz Marina restoranı": 6362, "Asiman Şadlıq Sarayının": 6363, "Kosmos restoranı": 6364, "Güneş restoranı": 6365, "Gəlin Qaya restoranı": 6366, "Çanaqqala restoranı": 6367, "Avrasiya klinikası": 6368, "Kimya şəhərciyi": 6369, "Respublika Müalicəvi Diaqnostika Mərkəzi": 6370, "Onkoloji klinika": 6371, "Baku Medical Babək": 6372, "Baku Medical 28 may": 6373, "Baku Medical Medilux": 6374, "Nəbz klinikası": 6375, "New Med Həsən Əliyev": 6376, "Vitamed Bakıxanov": 6377, "Semaşko xəstəxanası": 6378, "Medera Klinikası": 6379, "Oksigen klinikası": 6380, "Celamic klinikası": 6382, "Dunyagöz klinikası": 6383, "Dobromed": 6384, "Sağlam Ailə Nərimanov": 6385, "Sağlam Ailə 28 may": 6386, "Sağlam Ailə Sumqayıt": 6387, "Sağlam Ailə mkr": 6388, "Sağlam Ailə Gəncə": 6389, "Mərkəzi Klinika": 6390, "Mərkəzi Gömrük Hospitalı": 6391, "Miamed tibb mərkəzi": 6392, "Turan klinikası": 6393, "Yaşam tibb mərkəzi": 6394, "Diaqnoz tibb mərkəzi": 6395, "Artromed tibb mərkəzi": 6396, "LOR hospital klinikası": 6397, "Mərkəzi Neftçilər xəstəxanası": 6398, "Real Hospital": 6399, "Baku City hospital": 6400, "İnam tibb mərkəzi": 6401, "Spero hospital": 6402, "Bioloji təbabət": 6403, "Azər-Türk Med klinikası": 6404, "Büllur göz klinikası": 6405, "Biolab tibb mərkəzi": 6406, "Hayat Klinik medical centre": 6407, "Bakı Dəmiryol xəstəxanası": 6408, "Mayomed,Fizioterapiya mərkəzi və Reabilitasiya mərkəzi": 6409, "Alliance clinic": 6410, "Euromed tibb mərkəzi": 6411, "Arash Estetik": 6412, "Starlab tibb mərkəzi": 6413, "Medi House,Tibbi estetika mərkəzi": 6414, "Eurolab tibb mərkəzi": 6415, "Modern Hospital": 6416, "Turk-American Medical Center": 6417, "Elmed Tibb Mərkəzi": 6418, "Stimul Hospital": 6419, "Bakı Flebologiya mərkəzi": 6420, "Baku Clinic": 6421, "Bakı Sağlamlıq Mərkəzi": 6422, "Medline Esthetic Center": 6423, "Bakı Bərpa Mərkəzi": 6424, "City hospital": 6425, "Bravo Koroğlu": 6458, "Bravo Əhmədli": 6459, "Bravo 20 yanvar": 6460, "Bravo Nərimanov": 6461, "Bravo Qlobus Centre": 6462, "Neptun supermarket 28 may": 6463, "Neptun supermarket Tbilisi": 6464, "Araz supermarket Tbilisi": 6465, "Rahat supermarket Nərimanov": 6466, "Favorit market Elmlər": 6467, "Favorit market Nefçibaza": 6468, "Favorit market Azadlıq": 6469, "Favorit market Zaqulba": 6470, "Favorit market 20-ci sahə": 6471, "Bolmart 28 may": 6472, "Murad market Novxanı": 6473, "Fresco market Novxanı": 6474, "Ruslan 93 market": 6475, "Bravo Xətai": 6476, "İntourist hotel": 6477, "Riviera hotel": 6478, "Egoist Hotel and Restaurant": 6479, "Spring Hotel": 6480, "Olimpik Hotel": 6481, "Xalili plaza": 6482, "Aynalı plaza": 6483, "Babək plaza": 6484, "Caspian plaza": 6485, "Gümüş plaza": 6486, "Çınar plaza": 6487, "Altes plaza": 6488, "Qlobus plaza": 6489, "Avesta biznes mərkəzi": 6491, "Koroğlu heykəli": 6493, "Vaqif heykəli Masazır": 6494, "Əzizbəyov keykəli": 6495, "Aqanurov abidəsi": 6497, "Səməd Vurğun heykəli": 6498, "Hüseyn Cavid heykəli": 6499, "Puşkin heykəli": 6501, "Cəfər Cabbarlı heykəli": 6502, "Nizami heykəli": 6503, "Azad qadın heykəli": 6504, "Məşədi Dadaş məscidi": 6505, "Erto Mebel": 6587, "Kral şadlıq sarayı": 6588, "Gənclik parkı": 6664, "Heydər Əliyev park": 6711, "Ege Hospital": 6712, "Meat garden": 6713, "Albalı uşaq baxçası": 6714, "BAKIXANOV MALL": 6715, "Dövlət Sosial Müdafiə Fondu": 6716, "Asan xidmət": 6717, "Beynəlxalq universitet": 6758, "İST Petrol Tilbisi prospekti": 6759}};

  // Translate our intent into arenda.az filter params.
  var A_EMLAK = { menzil: { new: [370], old: [371], '': [370, 371] }, ev: [5, 861], ofis: [8], qaraj: [854], torpaq: [270], obyekt: [94] };
  var A_KIND = { region: 'rayon', metro: 'metro', settlement: 'menteqe', landmark: 'nisangah', city: 'city' };
  function placeKey(n) { return normalize(n).replace(/\s*(r|m|qes)\.?$/, '').replace(/[^a-z0-9]/g, ''); }
  function arendaId(kind, name) {
    var want = placeKey(name);
    var lists = [A_KIND[kind]].concat(['rayon', 'metro', 'menteqe', 'nisangah', 'city']);
    for (var i = 0; i < lists.length; i++) {
      var m = ARENDA[lists[i]];
      for (var k in m) if (placeKey(k) === want) return [lists[i], m[k]];
    }
    return null;
  }
  function arendaParams(r) {
    var p = [['elan_novu[' + (r.deal === 'rent' ? 2 : 1) + ']', r.deal === 'rent' ? 2 : 1]];
    var em = r.type === 'menzil' ? A_EMLAK.menzil[r.building || ''] : A_EMLAK[r.type];
    em.forEach(function (id) { p.push(['emlak_novu[' + id + ']', id]); });
    var rl = r.roomList && r.roomList.length ? r.roomList : (r.rooms ? [r.rooms] : []);
    if (rl.length) p.push(['otaq', Math.min.apply(null, rl)]);
    var city = 64;
    (r.places || []).forEach(function (x) {
      var hit = arendaId(x.kind, x.name);
      if (!hit) return;
      if (hit[0] === 'city') city = hit[1]; else p.push([hit[0] + '[]', hit[1]]);
    });
    p.push(['city[]', city]);
    if (r.minPrice) p.push(['price_min', r.minPrice]);
    if (r.maxPrice) p.push(['price_max', r.maxPrice]);
    if (r.minArea) p.push(['sahe_min', r.minArea]);
    if (r.maxArea) p.push(['sahe_max', r.maxArea]);
    if (r.minFloor) p.push(['mertebe_min', r.minFloor]);
    if (r.maxFloor) p.push(['mertebe_max', r.maxFloor]);
    if (r.documents === 0) p.push(['emlak_senedi[]', 79]);
    if (r.documents === 1) p.push(['emlak_senedi[]', 80]);
    if (r.loan === 0) { p.push(['satis_novu[]', 858]); p.push(['satis_novu[]', 859]); }
    var ord = { new_first: 2, price_asc: 3, price_desc: 4 }[r.sort];
    if (ord) p.push(['order', ord]);
    return p;
  }

  // Enabled upstream sources (e.g. ["arenda","tap"]), fetched once from the API.
  var _config = null;
  function configFor(apiBase) {
    if (!_config) _config = fetch(apiBase + '/api/config').then(function (r) { return r.json(); })
      .catch(function () { return { sources: ['arenda'] }; });
    return _config;
  }
  function sourcesFor(apiBase) {
    return configFor(apiBase).then(function (c) { return c.sources || [c.source || 'arenda']; });
  }

  // ipoteka.az / binam.az filter IDs (from their search forms, 2026-11-28), keyed by visible name.
  var IPOTEKA = {"city": {"Bakı": 3, "Astara": 10, "Ağcabədi": 5, "Ağdam": 6, "Ağdaş": 7, "Ağstafa": 75, "Ağsu": 9, "Balakən": 11, "Bərdə": 13, "Beyləqan": 12, "Biləsuvar": 14, "Cəbrayıl": 15, "Cəlilabad": 16, "Culfa": 79, "Daşkəsən": 17, "Füzuli": 18, "Gədəbəy": 19, "Gəncə": 20, "Goranboy": 21, "Göyçay": 22, "Göygöl": 23, "Göytəpə": 24, "Hacıqabul": 25, "İmişli": 33, "İsmayıllı": 34, "Kəlbəcər": 35, "Kürdəmir": 36, "Laçın": 43, "Lənkəran": 45, "Lerik": 44, "Masallı": 46, "Mingəçevir": 47, "Naftalan": 48, "Naxçıvan": 77, "Neftçala": 50, "Ordubad": 78, "Oğuz": 51, "Qax": 37, "Qazax": 38, "Qəbələ": 39, "Quba": 40, "Qubadlı": 41, "Qusar": 42, "Saatlı": 52, "Sabirabad": 53, "Şabran": 58, "Salyan": 54, "Şamaxı": 59, "Samux": 55, "Sədərək": 76, "Şəki": 60, "Şəmkir": 61, "Şirvan": 62, "Siyəzən": 56, "Sumqayıt": 57, "Şuşa": 63, "Tərtər": 64, "Tovuz": 65, "Türkiyə": 83, "Ucar": 66, "Xaçmaz": 26, "Xankəndi": 27, "Xırdalan": 28, "Xızı": 29, "Xocalı": 30, "Xocavənd": 31, "Xudat": 32, "Yardımlı": 67, "Yevlax": 68, "Zaqatala": 69, "Zəngilan": 70, "Zərdab": 71}};
  var BINAM = {"city": {"Abşeron": 77, "Astara": 8, "Ağcabədi": 2, "Ağdam": 3, "Ağdaş": 4, "Ağdərə": 5, "Ağstafa": 6, "Ağsu": 7, "Bakı": 1, "Balakən": 9, "Beyləqan": 10, "Biləsuvar": 11, "Bərdə": 12, "Culfa": 13, "Cəbrayıl": 14, "Cəlilabad": 15, "Daşkəsən": 16, "Dəliməmmədli": 17, "Füzuli": 18, "Goranboy": 19, "Göygöl": 21, "Göytəpə": 22, "Göyçay": 20, "Gədəbəy": 23, "Gəncə": 24, "Horadiz": 25, "Kürdəmir": 28, "Kəlbəcər": 29, "Laçın": 30, "Lerik": 31, "Liman": 32, "Lənkəran": 33, "Masallı": 34, "Mingəçevir": 35, "Naftalan": 36, "Naxçıvan": 37, "Neftçala": 38, "Ordubad": 40, "Oğuz": 39, "Qax": 41, "Qazax": 42, "Qobustan": 43, "Quba": 44, "Qubadlı": 45, "Qusar": 46, "Qəbələ": 47, "Saatlı": 48, "Sabirabad": 49, "Salyan": 52, "Samux": 54, "Siyəzən": 56, "Sumqayıt": 57, "Tovuz": 62, "Tərtər": 63, "Ucar": 64, "Xankəndi": 66, "Xaçmaz": 65, "Xocalı": 69, "Xocavənd": 70, "Xudat": 71, "Xırdalan": 67, "Xızı": 68, "Yardımlı": 72, "Yevlax": 73, "Zaqatala": 74, "Zəngilan": 75, "Zərdab": 76, "İmişli": 26, "İsmayıllı": 27, "Şabran": 50, "Şahbuz": 51, "Şamaxı": 53, "Şirvan": 55, "Şuşa": 58, "Şəki": 59, "Şəmkir": 60, "Şərur": 61}, "district": {"Binəqədi": 1, "Nizami": 2, "Nərimanov": 3, "Nəsimi": 4, "Sabunçu": 5, "Suraxanı": 6, "Səbail": 7, "Xətai": 8, "Yasamal": 9, "Qaradağ": 10, "Xəzər": 11}, "metro": {"20 yanvar": 1, "28 may": 2, "Azadlıq pros.": 3, "Bakmil": 4, "Cəfər Cabbarlı": 5, "Dərnəgül": 6, "Elmlər Akademiyası": 7, "Gənclik": 8, "Həzi Aslanov": 9, "Koroğlu": 10, "Memar Əcəmi": 11, "Neftçilər": 12, "Nizami": 13, "Nəriman Nərimanov": 14, "Nəsimi": 15, "Q.Qarayev": 16, "Sahil": 17, "Ulduz": 18, "Xalqlar dostluğu": 19, "İnşaatçılar": 20, "İçəri şəhər": 21, "Xətai": 22, "Əhmədli": 23}};

  function byName(map, name) {
    var want = placeKey(name);
    for (var k in map) if (placeKey(k) === want) return map[k];
    return null;
  }
  function roomsList(r) { return r.roomList && r.roomList.length ? r.roomList : (r.rooms ? [r.rooms] : []); }
  function firstPlace(r, kinds) {
    return (r.places || []).filter(function (x) { return kinds.indexOf(x.kind) !== -1; })[0];
  }

  // ipoteka.az: deal, property type, city, rooms, price/area, documents; place → text search.
  function ipotekaParams(r) {
    var p = [['ad_type', r.deal === 'rent' ? 1 : 0]];
    var pt = r.type === 'menzil' ? { new: [2], old: [3], '': [2, 3] }[r.building || '']
      : { ev: [4, 5], ofis: [7], qaraj: [8], torpaq: [9], obyekt: [10] }[r.type];
    pt.forEach(function (id) { p.push(['property_type[]', id]); });
    var city = firstPlace(r, ['city']);
    p.push(['city_id', (city && byName(IPOTEKA.city, city.name)) || 3]);
    roomsList(r).forEach(function (n) { p.push(['room_count[]', n]); });
    var pl = firstPlace(r, ['region', 'metro', 'settlement', 'landmark']);
    if (pl) p.push(['adsTextSearch', pl.name.replace(/\s*(r|m)\.$/, '')]);
    if (r.minPrice) p.push(['min_price', r.minPrice]);
    if (r.maxPrice) p.push(['max_price', r.maxPrice]);
    if (r.minArea) p.push(['min_area', r.minArea]);
    if (r.maxArea) p.push(['max_area', r.maxArea]);
    if (r.documents === 0) p.push(['document_type', 2]);
    var ord = { new_first: 'created_at', price_asc: 'min_to_max', price_desc: 'max_to_min' }[r.sort];
    if (ord) p.push(['search_order_by', ord]);
    return p;
  }

  // binam.az: deal, estate type, city/district/metro ids, rooms range, price/area.
  function binamParams(r) {
    var p = [['item_type_id', r.deal === 'rent' ? 2 : 1]];
    var et = r.type === 'menzil' ? { new: 1, old: 2 }[r.building || ''] : { ev: 3, obyekt: 5, ofis: 6, torpaq: 7 }[r.type];
    if (et) p.push(['estate_type_id', et]);
    var city = firstPlace(r, ['city']);
    p.push(['city_id', (city && byName(BINAM.city, city.name)) || 1]);
    var reg = firstPlace(r, ['region']), met = firstPlace(r, ['metro']);
    if (reg && byName(BINAM.district, reg.name)) p.push(['district_id', byName(BINAM.district, reg.name)]);
    if (met && byName(BINAM.metro, met.name)) p.push(['metro_id', byName(BINAM.metro, met.name)]);
    var rl = roomsList(r);
    if (rl.length) { p.push(['rooms_min', Math.min.apply(null, rl)]); if (Math.max.apply(null, rl) < 5) p.push(['rooms_max', Math.max.apply(null, rl)]); }
    if (r.minPrice) p.push(['price_min', r.minPrice]);
    if (r.maxPrice) p.push(['price_max', r.maxPrice]);
    if (r.minArea) p.push(['area_min', r.minArea]);
    if (r.maxArea) p.push(['area_max', r.maxArea]);
    return p;
  }

  // unvan.az: category id + city + free-text query (place, rooms) + price range.
  var UNVAN_CITY = {"Bakı": 31, "Xırdalan": 60, "Sumqayıt": 56, "Astara": 32, "Ağdaş": 33, "Ağstafa": 34, "Beyləqan": 35, "Biləsuvar": 36, "Bərdə": 37, "Cəlilabad": 38, "Gəncə": 41, "Gədəbəy": 1564, "Göytəpə": 39, "Göyçay": 40, "Hacıqabul": 42, "Lənkəran": 43, "Masallı": 44, "Mingəçevir": 45, "Naxçıvan": 1561, "Neftçala": 46, "Oğuz": 47, "Kürdəmir": 1562, "Qax": 48, "Quba": 49, "Qusar": 50, "Qəbələ": 51, "Saatlı": 52, "Sabirabad": 53, "Salyan": 54, "Siyəzən": 55, "Tovuz": 57, "Xaçmaz": 58, "Xudat": 59, "Xızı": 61, "Yevlax": 62, "Zaqatala": 63, "Zərdab": 64, "İmişli": 65, "İsmayıllı": 66, "Şabran": 67, "Şamaxı": 68, "Şirvan": 69, "Şəki": 70, "Şəmkir": 71, "Digər rayon": 1563, "Şuşa": 231, "Laçın": 232, "Kəlbəcər": 233, "Fizuli": 234, "Cəbrayıl": 235, "Zəngilan": 236, "Qubadlı": 237, "Hadrut": 238, "Xankəndi": 239, "Xocalı": 240};
  function unvanParams(r) {
    var cat = r.deal === 'rent' ? 260 : r.type === 'menzil' ? { new: 261, old: 262 }[r.building || '']
      : { ev: 263, ofis: 264, obyekt: 264, torpaq: 192 }[r.type];
    var p = [];
    if (cat) p.push(['catid', cat]);
    var city = firstPlace(r, ['city']);
    p.push(['city', (city && byName(UNVAN_CITY, city.name)) || 31]);
    var q = [];
    var pl = firstPlace(r, ['region', 'metro', 'settlement', 'landmark']);
    if (pl) q.push(pl.name.replace(/\s*(r|m)\.$/, ''));
    var rl = roomsList(r);
    if (rl.length === 1 && rl[0] < 5) q.push(rl[0] + ' otaqlı');
    if (!cat && r.type === 'menzil') q.push('mənzil');
    if (q.length) p.push(['query', q.join(' ')]);
    if (r.minPrice) p.push(['price', r.minPrice]);
    if (r.maxPrice) p.push(['price2', r.maxPrice]);
    return p;
  }

  // evv.az: rich GET filters (type, category, rooms, city/district/metro ids, price, area, floor, docs…).
  var EVV = {"city": {"Abşeron": 2, "Ağcabədi": 66, "Ağdam": 72, "Ağdaş": 6, "Ağstafa": 7, "Ağsu": 8, "Astara": 9, "Bakı": 1, "Balakən": 10, "Beyləqan": 12, "Bərdə": 11, "Biləsuvar": 13, "Cəbrayıl": 14, "Cəlilabad": 15, "Daşkəsən": 16, "Dəliməmmədli": 17, "Füzuli": 18, "Gədəbəy": 19, "Gəncə": 5, "Goranboy": 20, "Göyçay": 21, "Göygöl": 22, "Göytəpə": 23, "Hacıqabul": 24, "Horadiz": 25, "Xaçmaz": 61, "Xırdalan": 3, "Xızı": 64, "Xocavənd": 65, "Xudat": 62, "İmişli": 26, "İsmayıllı": 27, "Kəlbəcər": 28, "Kürdəmir": 29, "Qax": 40, "Qazax": 41, "Qəbələ": 42, "Qobustan": 43, "Quba": 44, "Qubadlı": 45, "Qusar": 46, "Laçın": 30, "Lerik": 32, "Lənkəran": 31, "Liman": 33, "Masallı": 34, "Mingəçevir": 35, "Nabran": 63, "Naftalan": 36, "Naxçıvan MR": 37, "Neftçala": 38, "Oğuz": 39, "Saatlı": 47, "Sabirabad": 48, "Salyan": 53, "Samux": 51, "Siyəzən": 56, "Sumqayıt": 4, "Şabran": 49, "Şamaxı": 50, "Şəki": 52, "Şəmkir": 54, "Şirvan": 55, "Şuşa": 57, "Tərtər": 58, "Tovuz": 59, "Ucar": 60, "Yardımlı": 67, "Yevlax": 68, "Zaqatala": 69, "Zəngilan": 70, "Zərdab": 71}, "region": {"Binəqədi": 1, "Nizami": 2, "Nərimanov": 3, "Nəsimi": 4, "Qaradağ": 5, "Sabunçu": 6, "Suraxanı": 7, "Səbail": 8, "Xətai": 9, "Yasamal": 10, "Xəzər": 11, "Pirallahı": 12}, "metro": {"20 Yanvar": 14, "28 May": 10, "8 Noyabr": 25, "Avtovağzal": 24, "Azadlıq prospekti": 17, "Bakmil": 22, "Cəfər Cabbarlı": 18, "Dərnəgül": 23, "Elmlər Akademiyası": 12, "Əhmədli": 2, "Gənclik": 9, "Həzi Aslanov": 1, "Xalqlar Dostluğu": 3, "Xətai": 19, "Xocəsən": 26, "İçəri Şəhər": 21, "İnşaatçılar": 13, "Koroğlu": 6, "Qara Qarayev": 5, "Memar Əcəmi": 15, "Neftçilər": 4, "Nəriman Nərimanov": 8, "Nəsimi": 16, "Nizami": 11, "Sahil": 20, "Ulduz": 7}};
  function evvParams(r) {
    var p = [['type', r.deal === 'rent' ? 2 : 1]];
    var cat = r.type === 'menzil' ? { new: 1, old: 2 }[r.building || ''] : { ev: 3, ofis: 4, obyekt: 4, torpaq: 5 }[r.type];
    if (cat) p.push(['category', cat]);
    var city = firstPlace(r, ['city']);
    p.push(['city', (city && byName(EVV.city, city.name)) || 1]);
    var reg = firstPlace(r, ['region']), met = firstPlace(r, ['metro']);
    if (reg && byName(EVV.region, reg.name)) p.push(['region', byName(EVV.region, reg.name)]);
    if (met && byName(EVV.metro, met.name)) p.push(['metro', byName(EVV.metro, met.name)]);
    roomsList(r).forEach(function (n) { p.push(['room[]', Math.min(n, 4)]); });
    if (r.minPrice) p.push(['price_min', r.minPrice]);
    if (r.maxPrice) p.push(['price_max', r.maxPrice]);
    if (r.minArea) p.push(['area_min', r.minArea]);
    if (r.maxArea) p.push(['area_max', r.maxArea]);
    if (r.minFloor) p.push(['floor_min', r.minFloor]);
    if (r.maxFloor) p.push(['floor_max', r.maxFloor]);
    if (r.documents === 0) p.push(['document', 2]);
    if (r.owner === 0) p.push(['broker', 1]);
    if (r.owner === 1) p.push(['broker', 2]);
    if (r.remake === 1) p.push(['repair_1', 0]);
    if (r.loan === 0) p.push(['credit_1', 0]);
    var ord = { new_first: 1, price_asc: 2, price_desc: 3 }[r.sort];
    if (ord) p.push(['order_by', ord]);
    return p;
  }

  // tezbazar.az: same platform as unvan.az; own categories (no new/old split for flats).
  function tezbazarParams(r) {
    var p = unvanParams(r).filter(function (kv) { return kv[0] !== 'catid' && kv[0] !== 'query'; });
    var cat = r.deal === 'rent' ? 262 : { menzil: 261, ev: 263, ofis: 264, obyekt: 264, torpaq: 192 }[r.type];
    if (cat) p.unshift(['catid', cat]);
    var q = [];
    var pl = firstPlace(r, ['region', 'metro', 'settlement', 'landmark']);
    if (pl) q.push(pl.name.replace(/\s*(r|m)\.$/, ''));
    var rl = roomsList(r);
    if (rl.length === 1 && rl[0] < 5) q.push(rl[0] + ' otaqlı');
    if (r.type === 'menzil' && r.building) q.push(r.building === 'new' ? 'yeni tikili' : 'köhnə tikili');
    if (q.length) p.push(['query', q.join(' ')]);
    return p;
  }

  // evonline.az: text-valued filters; district/metro as JSON arrays: rayon=["Yasamal r."], metro=["28 May m."].
  function evonlineParams(r) {
    var p = [['emeliyyat', r.deal === 'rent' ? 'Kirayə verilir' : 'Satılır'],
      ['emlak_novu', { menzil: 'Mənzil', ev: 'Həyət evi', ofis: 'Ofis', qaraj: 'Qaraj', obyekt: 'Obyekt', torpaq: 'Torpaq' }[r.type]]];
    var city = firstPlace(r, ['city']);
    p.push(['seher', city ? city.name.replace('/Abşeron', '') : 'Bakı']);
    var rl = roomsList(r);
    if (rl.length === 1) p.push(['otaq_sayi', rl[0]]);
    var reg = firstPlace(r, ['region']), met = firstPlace(r, ['metro']);
    if (reg) p.push(['rayon', JSON.stringify([reg.name.replace(/\s*r\.$/, '') + ' r.'])]);
    if (met) p.push(['metro', JSON.stringify([met.name.replace(/\s*m\.$/, '') + ' m.'])]);
    if (r.minPrice) p.push(['min_qiymet', r.minPrice]);
    if (r.maxPrice) p.push(['max_qiymet', r.maxPrice]);
    if (r.documents === 0) p.push(['cixarish', 1]);
    if (r.loan === 0) p.push(['ipoteka', 1]);
    return p;
  }

  // vipemlak.az: same platform as unvan.az, but only a text query is available.
  function vipemlakParams(r) {
    var q = [];
    var pl = firstPlace(r, ['region', 'metro', 'settlement', 'landmark', 'city']);
    if (pl) q.push(pl.name.replace(/\s*(r|m)\.$/, ''));
    var rl = roomsList(r);
    if (rl.length === 1 && rl[0] < 5) q.push(rl[0] + ' otaq');
    q.push(r.type === 'menzil' ? (r.building === 'old' ? 'köhnə tikili' : r.building === 'new' ? 'yeni tikili' : 'mənzil')
      : { ev: 'həyət evi', ofis: 'ofis', obyekt: 'obyekt', torpaq: 'torpaq', qaraj: 'qaraj' }[r.type]);
    if (r.deal === 'rent') q.push('kirayə');
    var p = [['query', q.join(' ')]];
    if (r.minPrice) p.push(['price', r.minPrice]);
    if (r.maxPrice) p.push(['price2', r.maxPrice]);
    return p;
  }

  // tap.az: category path + free-text keywords + price range.
  function tapParams(r) {
    var p = [['cat', r.type === 'menzil' ? 'menziller' : '']];
    var kw = [];
    var rl = r.roomList && r.roomList.length ? r.roomList : (r.rooms ? [r.rooms] : []);
    if (rl.length === 1 && rl[0] < 5) kw.push(rl[0] + '-otaqlı');
    if (r.type === 'menzil' && r.building) kw.push(r.building === 'new' ? 'yeni tikili' : 'köhnə tikili');
    if (r.type !== 'menzil') kw.push({ ev: 'həyət evi', ofis: 'ofis', qaraj: 'qaraj', torpaq: 'torpaq', obyekt: 'obyekt' }[r.type]);
    var pl = (r.places || []).filter(function (x) { return x.kind !== 'city'; })[0];
    if (pl) kw.push(pl.name.replace(/\s*(r|m)\.$/, ''));
    if (kw.length) p.push(['keywords', kw.join(' ')]);
    if (r.minPrice) p.push(['price_min', r.minPrice]);
    if (r.maxPrice) p.push(['price_max', r.maxPrice]);
    return p;
  }

  // tap.az has no sale/rent or multi-room filter in its URL: apply them here.
  // Words that tell which property type a card is (normalized text).
  var TYPE_WORDS = {
    menzil: /menzil|yeni tikili|kohne tikili|bina ev/,
    ev: /heyet evi|villa|bag evi|xususi ev|ev\/villa|heyet/,
    ofis: /ofis/, obyekt: /obyekt|magaza|biznes|anbar|istehsal|sex\b|kafe|restoran/, torpaq: /torpaq|sot/, qaraj: /qaraj/,
  };

  // Final safety net on every source's cards: the requested deal, rooms, property
  // type and place must match. Many sources can't filter by settlement/landmark
  // (or filter loosely), so without this e.g. a Ceyranbatan search shows Suraxanı.
  function filterForIntent(d, src, r) {
    var want = r.deal === 'rent' ? 'Kirayə' : 'Satılır';
    var rl = r.roomList && r.roomList.length ? r.roomList : (r.rooms ? [r.rooms] : []);
    var places = (r.places || []).filter(function (x) { return x.kind !== 'city'; })
      .map(function (x) { return placeKey(x.name); }).filter(function (k) { return k.length >= 3; });
    var before = d.items.length;
    d.items = d.items.filter(function (it) {
      if (it.deal && it.deal !== want) return false;
      if (rl.length && it.rooms) { var n = parseInt(it.rooms, 10); if (rl.indexOf(Math.min(n, 5)) === -1) return false; }
      var cat = normalize(it.category || '');
      if (cat) {
        // a card that clearly names another property type is dropped
        for (var t in TYPE_WORDS) if (t !== r.type && TYPE_WORDS[t].test(cat) && !TYPE_WORDS[r.type].test(cat)) return false;
      }
      if (places.length) {
        var hay = placeKey((it.location || []).join(' ') + ' ' + (it.category || '') + ' ' + (it.excerpt || ''));
        if (!places.some(function (k) { return hay.indexOf(k) !== -1; })) return false;
      }
      return true;
    });
    if (d.items.length !== before) d.total = d.items.length; // upstream total no longer applies
    return d;
  }

  // Merge results from several sources: interleave (or sort by price), drop duplicates.
  // ₼/m² for a card (only when area is in m²); 0 if unknown.
  function ppm(it) {
    var m = /([\d.,]+)\s*m²/.exec(it.area || '');
    var a = m ? parseFloat(m[1].replace(',', '.')) : 0;
    return a >= 10 && it.price > 0 ? it.price / a : 0;
  }
  function median(xs) {
    if (!xs.length) return 0;
    xs = xs.slice().sort(function (a, b) { return a - b; });
    var h = xs.length >> 1;
    return xs.length % 2 ? xs[h] : (xs[h - 1] + xs[h]) / 2;
  }
  // Market stats over the visible cards; marks cards ≥15% below the median ₼/m² as good deals.
  // Robust: values more than 3× away from the rough median are treated as bad data
  // (e.g. a monthly rent inside a sale listing) and ignored.
  function plausible(v, med) { return v > 0 && v >= med / 3 && v <= med * 3; }
  function marketStats(items) {
    var raw = items.map(ppm).filter(Boolean), rough = median(raw);
    var p = raw.filter(function (v) { return plausible(v, rough); });
    var med = median(p);
    var rp = median(items.map(function (i) { return i.price; }).filter(Boolean));
    var prices = items.map(function (i) { return i.price; }).filter(function (v) { return plausible(v, rp); });
    return { n: p.length, ppm: med, price: median(prices), min: prices.length ? Math.min.apply(null, prices) : 0, max: prices.length ? Math.max.apply(null, prices) : 0 };
  }
  // "Sərfəli": 15–50% below the median ₼/m² (bigger gaps are almost always bad data).
  var _lastPPM = 0; // median ₼/m² of the latest search, used to sanity-check compare values
  function markDeals(items, stats) {
    if (stats.n >= 6) _lastPPM = stats.ppm;
    items.forEach(function (it) {
      var v = ppm(it), off = v && stats.ppm ? 1 - v / stats.ppm : 0;
      it._deal = stats.n >= 6 && off >= 0.15 && off <= 0.5 ? Math.round(off * 100) : 0;
    });
  }

  function mergeResults(parts, sort) {
    var items = [], seen = {}, total = 0, i, k;
    for (i = 0; i < parts.length; i++) total += parts[i].total || 0;
    var max = Math.max.apply(null, parts.map(function (p) { return p.items.length; }));
    for (i = 0; i < max; i++) for (k = 0; k < parts.length; k++) {
      var it = parts[k].items[i];
      if (!it) continue;
      var sig = it.price + '|' + (it.area || '') + '|' + (it.rooms || '');
      if (seen[sig]) continue; // same flat listed on two sites
      seen[sig] = 1; items.push(it);
    }
    if (sort === 'price_asc') items.sort(function (a, b) { return a.price - b.price; });
    if (sort === 'price_desc') items.sort(function (a, b) { return b.price - a.price; });
    if (sort === 'ppm_asc') {
      var mp = median(items.map(ppm).filter(Boolean));
      var key = function (it) { var v = ppm(it); return plausible(v, mp) ? v : 1e12; };
      items.sort(function (a, b) { return key(a) - key(b); });
    }
    return { items: items, total: total, page: 1, pages: 1 };
  }

  function qs(p) {
    return p.map(function (kv) { return kv[0] + '=' + encodeURIComponent(kv[1]); }).join('&');
  }




  /** Returns links ordered from most specific to broadest. */
  function links(input) {
    var r = typeof input === 'string' ? parse(input) : input;
    var dealName = r.deal === 'rent' ? 'kirayə' : 'satılır';
    var out = [];
    var chips = describe(r);

    // 1) Exact match with all filters.
    out.push({ title: chips.join(' · '), params: params(r), intent: r, exact: true });

    // 2) If building type unknown and it is an apartment search, offer both variants.
    if (r.type === 'menzil' && !r.building && (r.rooms || r.place)) {
      out.push({ title: chips.concat('Yeni tikili').join(' · '), params: params(r, 'new'), intent: Object.assign({}, r, { building: 'new' }) });
      out.push({ title: chips.concat('Köhnə tikili').join(' · '), params: params(r, 'old'), intent: Object.assign({}, r, { building: 'old' }) });
    }

    // 3) Broader: same search without the place / price restriction.
    if ((r.places && r.places.length) || r.minPrice || r.maxPrice || r.minArea || r.minFloor || r.documents >= 0 || r.remake >= 0 || r.owner >= 0 || r.loan >= 0) {
      var wide = Object.assign({}, r, { place: null, places: [], exceptLast: false, minParcel: 0, maxParcel: 0, minPrice: 0, maxPrice: 0, minArea: 0, maxArea: 0, minFloor: 0, maxFloor: 0, documents: -1, remake: -1, owner: -1, loan: -1 });
      out.push({ title: describe(wide).join(' · ') + ' — bütün Bakı', params: params(wide), intent: wide });
    }

    // 4) Category page.
    out.push({ title: TYPE_NAMES[r.type] + ' — ' + dealName, params: params({ deal: r.deal, type: r.type, sort: r.sort, places: [] }),
      intent: Object.assign(parse(''), { deal: r.deal, type: r.type, sort: r.sort }) });
    return out;
  }

  // Words customers type; used to complete a half-typed last word.
  var VOCAB = [
    'mənzil', 'həyət evi', 'villa', 'bağ evi', 'ofis', 'qaraj', 'torpaq', 'obyekt', 'mağaza',
    'bina evi', 'kupçalı', 'təmirli', 'təmirsiz', 'sahibindən', 'kreditlə', 'kirayə', 'satılır', 'yeni tikili', 'köhnə tikili', 'ucuz', 'baha', 'ən yeni',
    '1 otaqlı', '2 otaqlı', '3 otaqlı', '4 otaqlı', '5 otaqlı',
  ].concat(DISTRICTS, METROS.map(function (m) { return m + ' metrosu'; }));

  /** Human-readable chips describing what was understood. */
  function describe(input) {
    var r = typeof input === 'string' ? parse(input) : input;
    var c = [];
    c.push(r.deal === 'rent' ? 'Kirayə' : 'Satılır');
    c.push(TYPE_NAMES[r.type]);
    if (r.rooms) c.push((r.rooms >= 5 ? '5+' : r.rooms) + ' otaq');
    (r.places || []).forEach(function (x) { c.push('📍 ' + x.name.replace(/ m\.$/, '') + KIND_SUFFIX[x.kind]); });
    if (r.exceptLast) c.push('Son mərtəbə olmasın');
    if (r.minParcel && r.maxParcel) c.push(r.minParcel + '–' + r.maxParcel + ' sot'); else if (r.minParcel) c.push(r.minParcel + '+ sot');
    if (r.minPrice && r.maxPrice) c.push(r.minPrice + '–' + r.maxPrice + ' ₼');
    else if (r.maxPrice) c.push(r.maxPrice + ' ₼-dək');
    else if (r.minPrice) c.push(r.minPrice + ' ₼-dan');
    if (r.minArea && r.maxArea) c.push(r.minArea + '–' + r.maxArea + ' m²'); else if (r.minArea) c.push(r.minArea + '+ m²');
    if (r.minFloor && r.minFloor === r.maxFloor) c.push(r.minFloor + '-ci mərtəbə'); else if (r.minFloor) c.push('1-ci mərtəbə olmasın');
    if (r.documents >= 0) c.push(r.documents === 0 ? 'Kupçalı' : 'Kupçasız');
    if (r.remake >= 0) c.push(r.remake === 1 ? 'Təmirli' : 'Təmirsiz');
    if (r.owner === 0) c.push('Sahibindən');
    if (r.loan === 0) c.push('Kreditlə');
    if (r.building) c.push(r.building === 'new' ? 'Yeni tikili' : 'Köhnə tikili');
    if (r.sort) c.push({ price_asc: 'Ucuzdan bahaya', price_desc: 'Bahadan ucuza', new_first: 'Ən yenilər' }[r.sort]);
    return c;
  }

  /**
   * Phrase suggestions while typing: completes the last half-typed word,
   * then proposes the most useful missing filter (deal → rooms → building → sort).
   */
  function suggest(q, max) {
    max = max || 5;
    var text = String(q).replace(/\s+/g, ' ').replace(/^\s/, '');
    var out = [];
    var add = function (s) { s = s.trim(); if (s && out.indexOf(s) === -1 && normalize(s) !== normalize(text.trim())) out.push(s); };

    // 1) Complete the last word ("kir" -> "kirayə", "2 ot" -> "2 otaqlı").
    var endsWithSpace = /\s$/.test(text);
    if (!endsWithSpace) {
      var words = text.split(' ');
      for (var n = Math.min(2, words.length); n >= 1; n--) {
        var tail = normalize(words.slice(-n).join(' '));
        if (tail.length < 2) continue;
        var head = words.slice(0, -n).join(' ');
        VOCAB.forEach(function (v) {
          var nv = normalize(v);
          if (nv.indexOf(tail) === 0 && nv !== tail) add(head + ' ' + v);
        });
      }
    }

    // 2) Propose the next filter based on what is still unknown.
    var base = out.length ? out[0] : text.trim();
    var r = parse(base);
    if (!r.place && r.type === 'menzil' && r.explicitType) ['Yasamal', 'Nəsimi', 'Nərimanov'].forEach(function (d) { add(base + ' ' + d + locative(d)); });
    if (base) {
      if (!r.explicitType) ['mənzil', 'həyət evi', 'ofis', 'torpaq'].forEach(function (w) { add(base + ' ' + w); });
      if (!r.explicitDeal) { add(base + ' kirayə'); add(base + ' satılır'); }
      if (r.type === 'menzil' && !r.rooms) ['2 otaqlı', '3 otaqlı'].forEach(function (w) { add(w + ' ' + base); });
      if (r.type === 'menzil' && !r.building) { add(base + ' yeni tikili'); add(base + ' köhnə tikili'); }
      if (!r.sort) add(base + ' ucuz');
    } else {
      ['2 otaqlı mənzil kirayə', '3 otaqlı yeni tikili', 'həyət evi satılır', 'kirayə ofis'].forEach(add);
    }
    return out.slice(0, max);
  }

  /**
   * Browser: renders an interactive filter panel + results grid.
   * Results come from our API (apiBase), which proxies the upstream source.
   */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // Per-browser storage (may be unavailable in private mode → fail silently).
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  var RECENT_KEY = 'evaxtar.recent', FAV_KEY = 'evaxtar.fav';
  var compareList = []; // cards picked for side-by-side comparison (max 4)
  function inCompare(id) { return compareList.some(function (c) { return c.id === id; }); }
  function toggleCompare(it) {
    var i = compareList.findIndex(function (c) { return c.id === it.id; });
    if (i >= 0) compareList.splice(i, 1);
    else { if (compareList.length >= 4) { alert('Ən çox 4 elan müqayisə etmək olar'); return false; } compareList.push(it); }
    document.dispatchEvent(new CustomEvent('evaxtar:compare'));
    return i < 0;
  }
  function recentSearches() { return store(RECENT_KEY) || []; }
  function saveRecent(q) {
    q = String(q || '').trim(); if (q.length < 2) return;
    var list = recentSearches().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q); store(RECENT_KEY, list.slice(0, 5));
  }
  function favourites() { return store(FAV_KEY) || []; }
  function isFav(id) { return favourites().some(function (f) { return f.id === id; }); }
  function toggleFav(it) {
    var list = favourites(), i = list.findIndex(function (f) { return f.id === it.id; });
    if (i >= 0) list.splice(i, 1); else list.unshift(it);
    store(FAV_KEY, list.slice(0, 200));
    document.dispatchEvent(new CustomEvent('evaxtar:fav'));
    return i < 0;
  }

  // Location options grouped by kind, de-duplicated by id (keeps the longest alias).
  var LOCATION_GROUPS = (function () {
    function uniq(map) {
      var byId = {};
      Object.keys(map).forEach(function (n) { var id = map[n]; if (!byId[id] || n.length > byId[id].length) byId[id] = n; });
      return Object.keys(byId).map(function (id) { return { id: +id, name: byId[id] }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name, 'az'); });
    }
    return [
      ['region', 'Rayonlar', uniq(REGIONS)],
      ['metro', 'Metro', uniq(METRO_IDS)],
      ['settlement', 'Qəsəbələr', uniq(SETTLEMENTS)],
      ['landmark', 'Nişangahlar', uniq(LANDMARKS)],
      ['city', 'Digər şəhərlər', uniq(CITIES).filter(function (c) { return c.id !== 1; })],
    ];
  })();

  var SORTS = [['', 'Ən uyğun'], ['new_first', 'Ən yenilər'], ['price_asc', 'Ucuzdan bahaya'], ['price_desc', 'Bahadan ucuza'], ['ppm_asc', '₼/m² üzrə ucuz']];

  function roomsOf(r) { return r.roomList || (r.rooms ? [r.rooms] : []); }

  function showResults(container, q, opts) {
    opts = opts || {};
    var root = typeof container === 'string' ? document.querySelector(container) : container;
    var apiBase = opts.api || '';
    _apiBase = apiBase;
    injectResultsCss();

    var st = { r: clone(opts.intent || parse(q)), page: opts.page || 1, more: false, req: 0,
      seen: {}, morePage: 1, moreDone: false, srcs: [], showFav: false, mOpen: false };
    st.r.roomList = roomsOf(st.r);
    if (!opts.intent) saveRecent(q);

    root.innerHTML = '';
    var panel = mk('div', 'kf');
    var bar = mk('div', 'kr-head');
    var count = mk('div', 'kr-count');
    var sortSel = select(SORTS, st.r.sort || '', function (v) { st.r.sort = v; change(); });
    sortSel.className = 'kf-sort';
    var favBtn = mk('button', 'kr-favbtn');
    favBtn.type = 'button';
    function drawFavBtn() { var n = favourites().length; favBtn.textContent = (st.showFav ? '← Nəticələr' : '♥ Seçilmişlər' + (n ? ' (' + n + ')' : '')); }
    favBtn.onclick = function () { st.showFav = !st.showFav; drawFavBtn(); st.showFav ? showFavourites() : load(); };
    document.addEventListener('evaxtar:fav', drawFavBtn);
    drawFavBtn();
    var shareBtn = mk('button', 'kr-sharebtn', '↗ Paylaş');
    shareBtn.type = 'button';
    shareBtn.onclick = function () { openShare(shareBtn, q); };
    var barRight = mk('div', 'kr-barright');
    // Saved-search alerts (only when the server has a Telegram bot configured)
    configFor(apiBase).then(function (cfg) {
      if (!cfg.alerts) return;
      var alertBtn = mk('button', 'kr-alertbtn', '🔔 Bildiriş al');
      alertBtn.type = 'button';
      alertBtn.title = 'Yeni elan çıxanda Telegram-da xəbər verək';
      alertBtn.onclick = function () { subscribeAlerts(alertBtn); };
      barRight.insertBefore(alertBtn, barRight.firstChild);
    });
    function subscribeAlerts(b) {
      var srcParams = {};
      ['arenda', 'binam', 'evv', 'evonline', 'ipoteka'].forEach(function (src) {
        if (st.srcs.indexOf(src) !== -1) srcParams[src] = qs(paramsFor(src));
      });
      var label = describe(st.r).join(' · ');
      // open the tab synchronously (popup blockers), fill it when the link arrives
      var w = window.open('', '_blank');
      b.disabled = true;
      fetch(apiBase + '/api/alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: label, sources: srcParams }) })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          b.disabled = false;
          if (!d.link) throw new Error(d.error || 'xəta');
          if (w) w.location = d.link; else location.href = d.link;
          toast('Telegram-da “Start” basın — bildirişlər aktiv olacaq');
        })
        .catch(function (e) { b.disabled = false; if (w) w.close(); toast('Bildiriş yaradılmadı: ' + e.message); });
    }
    barRight.appendChild(shareBtn);
    barRight.appendChild(favBtn);
    barRight.appendChild(sortSel);
    bar.appendChild(count);
    bar.appendChild(barRight);
    var grid = mk('div', 'kr-grid');
    var nav = mk('div', 'kr-nav');
    var statsBar = mk('div', 'kr-stats');
    var srcBar = mk('div', 'kr-srcbar');
    root.appendChild(panel);
    root.appendChild(bar);
    root.appendChild(statsBar);
    root.appendChild(srcBar);
    ensureCompareBar();
    root.appendChild(grid);
    root.appendChild(nav);

    var timer;
    function change(debounce) {
      st.page = 1;
      drawPanel();
      clearTimeout(timer);
      timer = setTimeout(load, debounce ? 450 : 0);
    }

    function drawPanel() {
      var r = st.r;
      panel.innerHTML = '';
      panel.classList.toggle('is-open', st.mOpen);
      // Mobile: the panel collapses behind one button (hidden on desktop via CSS)
      var mt = mk('button', 'kf-mtoggle', (st.mOpen ? '✕ Bağla' : '⚙ Filtrlər') + (activeCount(r) ? ' (' + activeCount(r) + ')' : ''));
      mt.type = 'button';
      mt.onclick = function () { st.mOpen = !st.mOpen; drawPanel(); };
      panel.appendChild(mt);

      // Row 1: deal + type + location
      var row1 = mk('div', 'kf-row kf-row1');
      row1.appendChild(field('Əməliyyat', segmented([['sale', 'Satılır'], ['rent', 'Kirayə']], r.deal, function (v) { r.deal = v; change(); })));
      row1.appendChild(field('Əmlak növü', select(Object.keys(TYPE_NAMES).map(function (k) { return [k, TYPE_NAMES[k]]; }), r.type,
        function (v) { r.type = v; if (v !== 'menzil') { r.roomList = []; r.building = ''; } change(); })));
      row1.appendChild(field('Yer', locationSelect(r, change), 'kf-grow'));
      panel.appendChild(row1);

      // Row 2: rooms + building + price
      var row2 = mk('div', 'kf-row kf-row2');
      if (r.type === 'menzil') {
        var rooms = mk('div', 'kf-seg');
        [1, 2, 3, 4, 5].forEach(function (n) {
          var on = r.roomList.indexOf(n) !== -1;
          var b = mk('button', on ? 'is-on' : '', n === 5 ? '5+' : String(n));
          b.type = 'button';
          b.onclick = function () {
            r.roomList = on ? r.roomList.filter(function (x) { return x !== n; }) : r.roomList.concat(n).sort();
            r.rooms = r.roomList.length === 1 ? r.roomList[0] : 0;
            change();
          };
          rooms.appendChild(b);
        });
        row2.appendChild(field('Otaq sayı', rooms));
        row2.appendChild(field('Tikili', segmented([['', 'Hamısı'], ['new', 'Yeni'], ['old', 'Köhnə']], r.building || '', function (v) { r.building = v; change(); })));
      }
      var priceField = field('Qiymət', range(r, 'minPrice', 'maxPrice', '₼'), 'kf-price');
      var presets = r.deal === 'rent'
        ? [[0, 500, '≤500'], [500, 800, '500–800'], [800, 1200, '800–1200'], [1200, 2000, '1200–2000'], [2000, 0, '2000+']]
        : [[0, 100000, '≤100k'], [100000, 200000, '100–200k'], [200000, 300000, '200–300k'], [300000, 500000, '300–500k'], [500000, 0, '500k+']];
      var chips = mk('div', 'kf-presets');
      presets.forEach(function (pz) {
        var on = (r.minPrice || 0) === pz[0] && (r.maxPrice || 0) === pz[1];
        var c = mk('button', 'kf-preset' + (on ? ' is-on' : ''), pz[2]); c.type = 'button';
        c.onclick = function () { if (on) { r.minPrice = 0; r.maxPrice = 0; } else { r.minPrice = pz[0]; r.maxPrice = pz[1]; } change(); };
        chips.appendChild(c);
      });
      priceField.appendChild(chips);
      row2.appendChild(priceField);
      panel.appendChild(row2);

      // More filters
      var activeMore = [r.minArea, r.maxArea, r.minFloor, r.exceptLast, r.documents >= 0, r.remake >= 0, r.owner >= 0, r.loan >= 0, r.minParcel]
        .filter(Boolean).length;
      var toggle = mk('button', 'kf-more', (st.more ? '▾ ' : '▸ ') + 'Daha çox filtr' + (activeMore ? ' (' + activeMore + ')' : ''));
      toggle.type = 'button';
      toggle.onclick = function () { st.more = !st.more; drawPanel(); };
      var actions = mk('div', 'kf-actions');
      actions.appendChild(toggle);
      if (activeCount(r) > 0) {
        var reset = mk('button', 'kf-reset', 'Sıfırla');
        reset.type = 'button';
        reset.onclick = function () { st.r = clone(parse('')); st.r.deal = r.deal; st.r.type = r.type; st.r.roomList = []; change(); };
        actions.appendChild(reset);
      }
      panel.appendChild(actions);

      if (st.more) {
        var row3 = mk('div', 'kf-row');
        if (r.type === 'torpaq' || r.type === 'ev') row3.appendChild(field('Torpaq', range(r, 'minParcel', 'maxParcel', 'sot')));
        if (r.type !== 'torpaq') row3.appendChild(field('Sahə', range(r, 'minArea', 'maxArea', 'm²')));
        if (r.type === 'menzil' || r.type === 'ofis') {
          row3.appendChild(field('Mərtəbə', range(r, 'minFloor', 'maxFloor')));
          row3.appendChild(field(' ', check('Son mərtəbə olmasın', r.exceptLast, function (v) { r.exceptLast = v; change(); })));
        }
        panel.appendChild(row3);
        var row4 = mk('div', 'kf-row');
        row4.appendChild(field('Sənəd', segmented([[-1, 'Hamısı'], [0, 'Kupçalı'], [1, 'Kupçasız']], r.documents, function (v) { r.documents = +v; change(); })));
        if (r.type !== 'torpaq') row4.appendChild(field('Təmir', segmented([[-1, 'Hamısı'], [1, 'Təmirli'], [0, 'Təmirsiz']], r.remake, function (v) { r.remake = +v; change(); })));
        row4.appendChild(field('Satıcı', segmented([[-1, 'Hamısı'], [0, 'Sahibindən'], [1, 'Vasitəçi']], r.owner, function (v) { r.owner = +v; change(); })));
        if (r.deal === 'sale') row4.appendChild(field('Kredit', segmented([[-1, 'Hamısı'], [0, 'Kreditlə']], r.loan, function (v) { r.loan = +v; change(); })));
        panel.appendChild(row4);
      }
    }

    function range(r, lo, hi, unit) {
      var w = mk('div', 'kf-range');
      [lo, hi].forEach(function (k, i) {
        var box = mk('div', 'kf-num');
        var inp = mk('input');
        inp.inputMode = unit === '₼' ? 'text' : 'numeric';
        inp.placeholder = i ? 'max' : 'min';
        if (unit === '₼') inp.title = 'Qısa yazmaq olar: 150k, 150 min, 1.2m';
        inp.value = r[k] ? money(r[k]) : '';
        inp.oninput = function () {
          var raw = inp.value.toLowerCase().replace(/\s/g, '');
          var m = /^(\d+(?:[.,]\d+)?)(k|min|mln|m)$/.exec(raw);
          var num;
          if (m) num = Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] === 'k' || m[2] === 'min' ? 1e3 : 1e6));
          else if (/(k|mi?n?|ml?n?)$/.test(raw)) { r[k] = r[k]; return; } // still typing a suffix
          else num = +raw.replace(/\D/g, '').slice(0, 9) || 0;
          inp.value = num ? money(num) : '';
          r[k] = num;
          st.page = 1;
          clearTimeout(timer);
          timer = setTimeout(function () { drawPanel(); load(); }, 600);
        };
        if (i) w.appendChild(mk('span', 'kf-dash', '—'));
        box.appendChild(inp);
        if (unit) box.appendChild(mk('span', 'kf-unit', unit));
        w.appendChild(box);
      });
      return w;
    }

    var PAGED = { binam: function (n) { return ['page', n]; }, evv: function (n) { return ['page', 24 * (n - 1)]; } };
    function paramsFor(src) {
      return ({ tap: tapParams, ipoteka: ipotekaParams, binam: binamParams, unvan: unvanParams, evv: evvParams, vipemlak: vipemlakParams, tezbazar: tezbazarParams, evonline: evonlineParams }[src] || arendaParams)(st.r);
    }
    function sig(it) { return it.price + '|' + (it.area || '') + '|' + (it.rooms || ''); }

    // Which sites returned results: only sources with ≥1 card are listed; click to filter.
    function drawSources() {
      srcBar.innerHTML = '';
      var counts = {}, total = 0;
      [].forEach.call(grid.querySelectorAll('.kc'), function (c) {
        var s0 = c.getAttribute('data-src'); if (!s0) return;
        counts[s0] = (counts[s0] || 0) + 1; total++;
      });
      var names = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x]; });
      if (!names.length) return;
      if (st.srcFilter && !counts[st.srcFilter]) st.srcFilter = '';
      function chip(name, label, n) {
        var c = mk('button', 'kr-src' + ((st.srcFilter || '') === name ? ' is-on' : ''));
        c.type = 'button';
        c.appendChild(mk('span', null, label)); c.appendChild(mk('b', null, String(n)));
        c.onclick = function () { st.srcFilter = name; applySrcFilter(); drawSources(); };
        srcBar.appendChild(c);
      }
      srcBar.appendChild(mk('span', 'kr-src-l', 'Mənbələr:'));
      chip('', 'Hamısı', total);
      names.forEach(function (n) { chip(n, n, counts[n]); });
    }
    function applySrcFilter() {
      [].forEach.call(grid.querySelectorAll('.kc'), function (c) {
        c.style.display = !st.srcFilter || c.getAttribute('data-src') === st.srcFilter ? '' : 'none';
      });
    }

    function drawStats() {
      statsBar.innerHTML = '';
      var s0 = st.stats;
      if (!s0 || s0.n < 3) return;
      function stat(label, val) { var d = mk('div', 'kr-stat'); d.appendChild(mk('span', 'kr-stat-l', label)); d.appendChild(mk('b', null, val)); statsBar.appendChild(d); }
      stat('Orta qiymət (m²)', money(Math.round(s0.ppm)) + ' ₼/m²');
      stat('Median qiymət', money(Math.round(s0.price)) + ' ₼');
      stat('Qiymət aralığı', money(s0.min) + ' – ' + money(s0.max) + ' ₼');
      statsBar.appendChild(mk('div', 'kr-stat-note', '“Sərfəli” — orta ₼/m²-dən ən azı 15% ucuz elanlar (' + s0.n + ' elan əsasında)'));
    }

    function showFavourites() {
      var favs = favourites();
      grid.innerHTML = ''; nav.innerHTML = ''; srcBar.innerHTML = '';
      count.textContent = favs.length + ' seçilmiş elan';
      if (!favs.length) grid.appendChild(mk('div', 'kr-empty', 'Hələ seçilmiş elan yoxdur. Kartdakı ♥ ilə əlavə edin.'));
      favs.forEach(function (it) { grid.appendChild(card(it)); });
    }

    // "Daha çox göstər": next page from sources that support paging.
    function loadMore(btn) {
      var paged = st.srcs.filter(function (s) { return PAGED[s]; });
      if (!paged.length) return;
      btn.disabled = true; btn.textContent = 'Yüklənir…';
      st.morePage++;
      var reqId = st.req;
      Promise.all(paged.map(function (src) {
        var sp = paramsFor(src).filter(function (kv) { return kv[0] !== 'page'; }).concat([PAGED[src](st.morePage), ['src', src]]);
        return fetch(apiBase + '/api/search?' + qs(sp)).then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { return d ? filterForIntent(d, src, st.r) : null; }).catch(function () { return null; });
      })).then(function (parts) {
        if (reqId !== st.req) return;
        var added = 0;
        parts.filter(Boolean).forEach(function (d) {
          if (st.stats) markDeals(d.items, st.stats);
          d.items.forEach(function (it) { var k = sig(it); if (st.seen[k]) return; st.seen[k] = 1; grid.appendChild(card(it)); added++; });
        });
        if (!added) st.moreDone = true;
        drawSources(); applySrcFilter();
        drawMore();
      });
    }
    function drawMore() {
      nav.innerHTML = '';
      if (st.showFav || st.moreDone || !st.srcs.some(function (s) { return PAGED[s]; })) return;
      var b = btn('Daha çox göstər', function () { loadMore(b); });
      b.className += ' kr-more';
      nav.appendChild(b);
    }

    function load() {
      st.showFav = false; drawFavBtn(); st.stats = null; statsBar.innerHTML = ''; srcBar.innerHTML = '';
      st.seen = {}; st.morePage = 1; st.moreDone = false;
      var id = ++st.req;
      var p = params(st.r).filter(function (kv) { return kv[0] !== 'page'; }).concat([['page', st.page]]);
      count.textContent = 'Axtarılır…';
      grid.classList.add('is-loading');
      if (!grid.children.length) for (var i = 0; i < 8; i++) grid.appendChild(mk('div', 'kr-card kr-skel'));
      nav.innerHTML = '';
      if (typeof opts.onFilters === 'function') opts.onFilters(clone(st.r));

      sourcesFor(apiBase).then(function (srcs) {
        st.srcs = srcs;
        // Query every enabled source in parallel; a failing source is skipped.
        return Promise.all(srcs.map(function (src) {
          var sp = paramsFor(src);
          return fetch(apiBase + '/api/search?' + qs(sp.concat([['src', src]])))
            .then(function (res) { if (!res.ok) throw new Error(src + ' HTTP ' + res.status); return res.json(); })
            .then(function (d) { return filterForIntent(d, src, st.r); })
            .catch(function (err) { if (window.console) console.warn('[KubSearch] source failed:', err); return null; });
        }));
      })
        .then(function (parts) {
          var ok = parts.filter(Boolean);
          if (!ok.length) throw new Error('all sources failed');
          return mergeResults(ok, st.r.sort);
        })
        .then(function (data) {
          if (id !== st.req) return; // a newer search is running
          grid.classList.remove('is-loading');
          grid.innerHTML = '';
          count.textContent = data.total.toLocaleString('az-AZ') + ' elan tapıldı';
          if (!data.items.length) {
            var empty = mk('div', 'kr-empty');
            empty.appendChild(mk('div', 'kr-empty-t', 'Bu filtrlərlə elan tapılmadı'));
            empty.appendChild(mk('div', null, 'Yeri, qiyməti və ya otaq sayını dəyişməyə çalışın.'));
            if (activeCount(st.r)) {
              var b = mk('button', 'kr-btn', 'Filtrləri sıfırla');
              b.type = 'button';
              b.onclick = function () { var d = st.r.deal, t = st.r.type; st.r = clone(parse('')); st.r.deal = d; st.r.type = t; st.r.roomList = []; change(); };
              empty.appendChild(b);
            }
            grid.appendChild(empty);
          }
          st.stats = marketStats(data.items);
          markDeals(data.items, st.stats);
          drawStats();
          data.items.forEach(function (it) { st.seen[sig(it)] = 1; grid.appendChild(card(it)); });
          st.srcFilter = '';
          drawSources();
          drawMore();
        })
        .catch(function (err) {
          if (window.console) console.error('[KubSearch] results error:', err);
          if (id !== st.req) return;
          grid.classList.remove('is-loading');
          grid.innerHTML = '';
          count.textContent = '';
          grid.appendChild(mk('div', 'kr-empty', 'Nəticələr yüklənmədi. Bir az sonra yenidən cəhd edin.'));
        });
    }

    function drawNav(data) {
      nav.innerHTML = '';
      if ((data.pages || 1) <= 1) return;
      var go = function (n) { st.page = n; load(); root.scrollIntoView({ behavior: 'smooth' }); };
      var prev = btn('‹', function () { go(data.page - 1); }); prev.disabled = data.page <= 1; nav.appendChild(prev);
      var from = Math.max(1, data.page - 2), to = Math.min(data.pages, data.page + 2);
      if (from > 1) { nav.appendChild(btn('1', function () { go(1); })); if (from > 2) nav.appendChild(mk('span', null, '…')); }
      for (var n = from; n <= to; n++) (function (n) {
        var b = btn(String(n), function () { go(n); });
        if (n === data.page) b.className += ' is-on';
        nav.appendChild(b);
      })(n);
      if (to < data.pages) { if (to < data.pages - 1) nav.appendChild(mk('span', null, '…')); nav.appendChild(btn(String(data.pages), function () { go(data.pages); })); }
      var next = btn('›', function () { go(data.page + 1); }); next.disabled = data.page >= data.pages; nav.appendChild(next);
    }

    drawPanel();
    load();
    return { getFilters: function () { return clone(st.r); } };
  }

  function openShare(anchor, q) {
    var url = location.origin + location.pathname + '?q=' + encodeURIComponent(q || '');
    var text = 'Əmlak axtarışı: ' + (q || '');
    if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
      navigator.share({ title: document.title, text: text, url: url }).catch(function () {});
      return;
    }
    var old = document.querySelector('.kr-sharepop'); if (old) { old.remove(); return; }
    var pop = mk('div', 'kr-sharepop');
    function item(label, fn) { var b = mk('button', null, label); b.type = 'button'; b.onclick = function () { fn(); pop.remove(); }; pop.appendChild(b); }
    item('🔗 Linki kopyala', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast('Link kopyalandı'); }, function () { prompt('Linki kopyalayın:', url); });
    });
    item('WhatsApp', function () { window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank'); });
    item('Telegram', function () { window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text), '_blank'); });
    anchor.parentNode.style.position = 'relative';
    anchor.parentNode.appendChild(pop);
    setTimeout(function () { document.addEventListener('click', function off(e) { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); document.removeEventListener('click', off); } }); }, 0);
  }

  function toast(msg) {
    var t = mk('div', 'kr-toast', msg); document.body.appendChild(t);
    setTimeout(function () { t.classList.add('is-in'); }, 10);
    setTimeout(function () { t.remove(); }, 2200);
  }

  function ensureCompareBar() {
    if (document.querySelector('.kr-cmpbar')) return;
    var bar = mk('div', 'kr-cmpbar');
    var label = mk('span'); var view = mk('button', 'kr-cmp-view', 'Müqayisə et'); var clr = mk('button', 'kr-cmp-clr', 'Təmizlə');
    view.type = clr.type = 'button';
    view.onclick = openCompare;
    clr.onclick = function () { compareList.length = 0; document.dispatchEvent(new CustomEvent('evaxtar:compare')); };
    bar.appendChild(label); bar.appendChild(clr); bar.appendChild(view);
    document.body.appendChild(bar);
    function upd() { bar.classList.toggle('is-on', compareList.length > 0); label.textContent = '⇄ ' + compareList.length + ' elan seçilib' + (compareList.length < 2 ? ' (ən az 2)' : ''); view.disabled = compareList.length < 2; }
    document.addEventListener('evaxtar:compare', upd); upd();
  }

  function openCompare() {
    var ov = mk('div', 'kr-modal'); var box = mk('div', 'kr-modal-box');
    var head = mk('div', 'kr-modal-head'); head.appendChild(mk('h3', null, 'Müqayisə'));
    var x = mk('button', 'kr-modal-x', '✕'); x.type = 'button'; x.onclick = function () { ov.remove(); }; head.appendChild(x);
    box.appendChild(head);
    var wrap = mk('div', 'kr-cmp-wrap'); var tbl = mk('table', 'kr-cmp-table');
    var ppms = compareList.map(ppm);
    var ok = function (v) { return v && (!_lastPPM || plausible(v, _lastPPM)); };
    var best = Math.min.apply(null, ppms.filter(ok).concat([1e12]));
    var rows = [
      ['', function (it) { var d = mk('div'); if (it.image) { var im = mk('img'); im.src = local(it.image); d.appendChild(im); } return d; }],
      ['Qiymət', function (it) { return money(it.price) + ' ₼'; }],
      ['₼/m²', function (it, i) { var v = ppms[i]; var c = mk('span', ok(v) && v === best ? 'kr-best' : (v && !ok(v) ? 'kr-odd' : ''), v ? money(Math.round(v)) + ' ₼' + (ok(v) ? '' : ' ?') : '—'); if (v && !ok(v)) c.title = 'Bazar ortalamasından çox fərqlidir — məlumat səhv ola bilər'; return c; }],
      ['Növ', function (it) { return it.category || '—'; }],
      ['Otaq', function (it) { return it.rooms || '—'; }],
      ['Sahə', function (it) { return it.area || '—'; }],
      ['Mərtəbə', function (it) { return it.floor || '—'; }],
      ['Yer', function (it) { return (it.location || []).join(', ') || '—'; }],
      ['Sənəd', function (it) { return it.documents || '—'; }],
      ['Satıcı', function (it) { return it.owner || '—'; }],
      ['Tarix', function (it) { return relDate(it.date) || '—'; }],
      ['', function (it) { var a = mk('a', 'kr-btn', 'Elana bax ↗'); a.href = local(it.url); a.target = '_blank'; a.rel = 'noopener'; return a; }],
    ];
    rows.forEach(function (r) {
      var tr = mk('tr'); tr.appendChild(mk('th', null, r[0]));
      compareList.forEach(function (it, i) { var td = mk('td'); var v = r[1](it, i); typeof v === 'string' ? td.textContent = v : td.appendChild(v); tr.appendChild(td); });
      tbl.appendChild(tr);
    });
    wrap.appendChild(tbl); box.appendChild(wrap); ov.appendChild(box);
    ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
    document.body.appendChild(ov);
  }

  function activeCount(r) {
    return [(r.places || []).length, roomsOf(r).length, r.building, r.minPrice, r.maxPrice, r.minArea, r.maxArea, r.minFloor,
      r.exceptLast, r.documents >= 0, r.remake >= 0, r.owner >= 0, r.loan >= 0, r.minParcel].filter(Boolean).length;
  }

  function field(label, control, cls) {
    var f = mk('label', 'kf-field' + (cls ? ' ' + cls : ''));
    f.appendChild(mk('span', 'kf-label', label));
    f.appendChild(control);
    return f;
  }

  function select(options, value, onChange) {
    var s = mk('select');
    options.forEach(function (o) { var op = mk('option', null, o[1]); op.value = o[0]; s.appendChild(op); });
    s.value = value;
    s.onchange = function () { onChange(s.value); };
    return s;
  }

  function segmented(options, value, onChange) {
    var w = mk('div', 'kf-seg');
    options.forEach(function (o) {
      var b = mk('button', String(o[0]) === String(value) ? 'is-on' : '', o[1]);
      b.type = 'button';
      b.onclick = function () { onChange(o[0]); };
      w.appendChild(b);
    });
    return w;
  }

  function check(label, value, onChange) {
    var w = mk('span', 'kf-check');
    var c = mk('input'); c.type = 'checkbox'; c.checked = !!value;
    c.onchange = function () { onChange(c.checked); };
    w.appendChild(c);
    w.appendChild(document.createTextNode(' ' + label));
    return w;
  }

  var KIND_LABEL = { region: 'Rayon', metro: 'Metro', settlement: 'Qəsəbə', landmark: 'Nişangah', city: 'Şəhər' };

  // Searchable location picker: type to filter ~600 places, grouped badges, keyboard support.
  function locationSelect(r, change) {
    var wrap = mk('div', 'kf-combo');
    var inp = mk('input'); inp.type = 'text'; inp.placeholder = 'Rayon, metro, qəsəbə və ya nişangah…';
    inp.setAttribute('autocomplete', 'off'); inp.setAttribute('role', 'combobox');
    var badge = mk('span', 'kf-combo-badge'); var clr = mk('button', 'kf-combo-clr', '✕'); clr.type = 'button'; clr.title = 'Təmizlə';
    var list = mk('div', 'kf-combo-list'); list.hidden = true;
    wrap.appendChild(badge); wrap.appendChild(inp); wrap.appendChild(clr); wrap.appendChild(list);

    var cur = (r.places || [])[0];
    function showCurrent() {
      cur = (r.places || [])[0];
      inp.value = cur ? cur.name.replace(/ m\.$/, '') : '';
      badge.textContent = cur ? KIND_LABEL[cur.kind] || '' : '';
      badge.hidden = !cur; clr.hidden = !cur;
      wrap.classList.toggle('has-value', !!cur);
    }
    showCurrent();

    var all = [];
    LOCATION_GROUPS.forEach(function (g) { g[2].forEach(function (p) { all.push({ kind: g[0], id: p.id, name: p.name, key: fuzzKey(p.name) }); }); });
    var rows = [], active = -1;

    function pick(p) {
      if (p) { r.place = { kind: p.kind, id: p.id, name: p.name }; r.places = [r.place]; }
      else { r.places = []; r.place = null; }
      list.hidden = true; showCurrent(); change();
    }
    function render() {
      var q = fuzzKey(inp.value.trim());
      var hits = all.filter(function (p) { return !q || p.key.indexOf(q) !== -1; });
      hits.sort(function (a2, b2) {
        var ra = a2.key.indexOf(q) === 0 ? 0 : 1, rb = b2.key.indexOf(q) === 0 ? 0 : 1;
        var order = ['region', 'metro', 'settlement', 'city', 'landmark'];
        return ra - rb || order.indexOf(a2.kind) - order.indexOf(b2.kind) || a2.name.localeCompare(b2.name, 'az');
      });
      hits = hits.slice(0, q ? 40 : 30);
      list.innerHTML = ''; rows = []; active = -1;
      var any = mk('button', 'kf-combo-opt kf-combo-any'); any.type = 'button';
      any.appendChild(mk('span', null, 'Bütün Bakı'));
      any.onmousedown = function (e) { e.preventDefault(); pick(null); };
      list.appendChild(any); rows.push(null);
      if (!hits.length) list.appendChild(mk('div', 'kf-combo-empty', 'Tapılmadı'));
      hits.forEach(function (p) {
        var o = mk('button', 'kf-combo-opt'); o.type = 'button';
        o.appendChild(mk('span', null, p.name.replace(/ m\.$/, '')));
        o.appendChild(mk('span', 'kf-kind kf-kind--' + p.kind, KIND_LABEL[p.kind]));
        o.onmousedown = function (e) { e.preventDefault(); pick(p); };
        list.appendChild(o); rows.push(p);
      });
      list.hidden = false;
    }
    function hl() { [].forEach.call(list.querySelectorAll('.kf-combo-opt'), function (n, i) { n.classList.toggle('is-active', i === active); if (i === active) n.scrollIntoView({ block: 'nearest' }); }); }
    inp.onfocus = function () { inp.select(); render(); };
    inp.oninput = render;
    inp.onblur = function () { setTimeout(function () { list.hidden = true; showCurrent(); }, 120); };
    inp.onkeydown = function (e) {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { active = Math.min(active + 1, rows.length - 1); hl(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); hl(); e.preventDefault(); }
      else if (e.key === 'Enter') { pick(rows[active >= 0 ? active : (rows.length > 1 ? 1 : 0)]); inp.blur(); e.preventDefault(); }
      else if (e.key === 'Escape') { list.hidden = true; inp.blur(); }
    };
    clr.onclick = function () { pick(null); };
    return wrap;
  }

  var _apiBase = '';
  function apiBaseFor() { return _apiBase; }
  function local(u) { return !u || /^https?:/.test(u) ? u : _apiBase + u; }

  // Inline SVG icons (stroke = currentColor) so cards look crisp in any theme.
  var ICONS = {
    bed: '<path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 14h18M7 10V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v3M3 18v2M21 18v2"/>',
    area: '<path d="M4 4h16v16H4z"/><path d="M4 9h3M4 14h3M9 4v3M14 4v3"/>',
    floor: '<path d="M5 21V5l7-3 7 3v16"/><path d="M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    img: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
  };
  function icon(name) {
    var s = document.createElement('span');
    s.className = 'kc-ic';
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';
    return s;
  }

  function num(s) { var m = String(s || '').replace(/\s/g, '').match(/[\d.]+/); return m ? parseFloat(m[0]) : 0; }
  function money(n) { return n.toLocaleString('az-AZ').replace(/,/g, ' '); }

  function relDate(d) {
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d || '');
    if (!m) return d || '';
    var then = new Date(+m[3], +m[2] - 1, +m[1]);
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var days = Math.round((today - then) / 86400000);
    if (days <= 0) return 'Bu gün';
    if (days === 1) return 'Dünən';
    if (days < 7) return days + ' gün əvvəl';
    return d;
  }

  var SRC_BY_PREFIX = { a: 'arenda.az', i: 'ipoteka.az', b: 'binam.az', e: 'evv.az', u: 'unvan.az', z: 'tezbazar.az', o: 'evonline.az', t: 'tap.az', v: 'vipemlak.az' };
  function sourceOf(it) { return SRC_BY_PREFIX[String(it.id || '').charAt(0)] || ''; }

  function card(it) {
    var a = mk('a', 'kc' + (it.vip ? ' is-vip' : ''));
    a.setAttribute('data-src', sourceOf(it));
    a.href = local(it.url); a.target = '_blank'; a.rel = 'noopener noreferrer';

    // Photo with overlays
    var pic = mk('div', 'kc-pic');
    if (it.image) {
      var img = mk('img'); img.src = local(it.image); img.loading = 'lazy'; img.alt = it.category || '';
      img.onerror = function () { pic.classList.add('no-img'); img.remove(); };
      pic.appendChild(img);
    } else pic.classList.add('no-img');
    pic.appendChild(icon('img')).className += ' kc-ph';
    var tl = mk('div', 'kc-tags');
    if (it.vip) tl.appendChild(mk('span', 'kc-tag kc-tag--vip', 'VIP'));
    if (it.documents) tl.appendChild(mk('span', 'kc-tag', it.documents));
    if (it.owner && /mülkiyyət/.test(it.owner)) tl.appendChild(mk('span', 'kc-tag kc-tag--owner', 'Sahibindən'));
    pic.appendChild(tl);
    if (it.deal) pic.appendChild(mk('span', 'kc-deal' + (/Kiray/.test(it.deal) ? ' is-rent' : ''), it.deal));
    var heart = mk('span', 'kc-fav' + (isFav(it.id) ? ' is-on' : ''), '♥');
    heart.setAttribute('role', 'button');
    heart.setAttribute('aria-label', 'Seçilmişlərə əlavə et');
    heart.onclick = function (e) {
      e.preventDefault(); e.stopPropagation();
      heart.classList.toggle('is-on', toggleFav(it));
    };
    pic.appendChild(heart);
    var cmp = mk('span', 'kc-cmp' + (inCompare(it.id) ? ' is-on' : ''), '⇄');
    cmp.setAttribute('role', 'button');
    cmp.title = 'Müqayisəyə əlavə et';
    cmp.onclick = function (e) { e.preventDefault(); e.stopPropagation(); cmp.classList.toggle('is-on', toggleCompare(it) && inCompare(it.id)); };
    document.addEventListener('evaxtar:compare', function () { cmp.classList.toggle('is-on', inCompare(it.id)); });
    pic.appendChild(cmp);
    if (it._deal) tl.appendChild(mk('span', 'kc-tag kc-tag--deal', 'Sərfəli −' + it._deal + '%'));
    var priceBox = mk('div', 'kc-pricebox');
    var price = mk('div', 'kc-price');
    price.appendChild(document.createTextNode(money(it.price) + ' '));
    price.appendChild(mk('span', 'kc-cur', it.currency === 'AZN' || !it.currency ? '₼' : it.currency));
    if (/Kiray/.test(it.deal || '')) price.appendChild(mk('span', 'kc-per', '/ay'));
    priceBox.appendChild(price);
    var area = num(it.area);
    if (area && /m²/.test(it.area || '') && !/Kiray/.test(it.deal || '')) priceBox.appendChild(mk('div', 'kc-ppm', money(Math.round(it.price / area)) + ' ₼/m²'));
    pic.appendChild(priceBox);
    a.appendChild(pic);

    // Body
    var b = mk('div', 'kc-body');
    var cat = (it.category || '').replace(/^Bina ev mənzil/, 'Mənzil').replace(/\s*·\s*/g, ' · ');
    b.appendChild(mk('div', 'kc-title', cat || 'Elan'));

    var facts = mk('div', 'kc-facts');
    function fact(ic, text) { if (!text) return; var f = mk('span', 'kc-fact'); f.appendChild(icon(ic)); f.appendChild(mk('span', null, text)); facts.appendChild(f); }
    fact('bed', it.rooms && it.rooms.replace(/\s*\(.*\)/, ''));
    fact('area', it.area);
    fact('floor', it.floor && it.floor.replace(/\s*Mərtəbə/i, ' mərt.'));
    if (facts.children.length) b.appendChild(facts);

    var loc = (it.location || []).filter(function (x) { return x !== 'Bakı/Abşeron'; });
    if (loc.length) {
      var l = mk('div', 'kc-loc'); l.appendChild(icon('pin')); l.appendChild(mk('span', null, loc.join(' · '))); b.appendChild(l);
    }
    if (it.excerpt) b.appendChild(mk('p', 'kc-desc', it.excerpt));

    var foot = mk('div', 'kc-foot');
    var dt = mk('span', 'kc-date'); dt.appendChild(icon('clock')); dt.appendChild(mk('span', null, relDate(it.date))); foot.appendChild(dt);
    if (/remade|düzəlmə/i.test(it.rooms || '')) foot.appendChild(mk('span', 'kc-pill', 'Təmirli'));
    if (it.owner && /vasitəçi/.test(it.owner)) foot.appendChild(mk('span', 'kc-pill kc-pill--muted', 'Vasitəçi'));
    if (sourceOf(it)) foot.appendChild(mk('span', 'kc-src', sourceOf(it)));
    b.appendChild(foot);
    a.appendChild(b);
    return a;
  }

  var PANEL_CSS =
    '.kf{padding:20px 22px;gap:18px;border:1px solid #eceef1;box-shadow:0 1px 2px rgba(16,24,40,.04)}' +
    '.kf-label{font-size:11px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;min-height:14px}' +
    '.kf-field{gap:7px}' +
    '.kf-row1{display:grid;grid-template-columns:auto minmax(190px,240px) 1fr;gap:16px;align-items:end}' +
    '.kf-row2{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}.kf-price{flex:1;min-width:280px}' +
    '.kf select,.kf input,.kf-seg,.kf-combo,.kf-num{height:44px;box-sizing:border-box}' +
    '.kf select{border-radius:10px;padding:0 36px 0 14px;font-weight:500;appearance:none;-webkit-appearance:none;cursor:pointer;' +
    'background:#fff url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%236b7280%27 stroke-width=%272.5%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E") no-repeat right 14px center}' +
    '.kf-seg{border-radius:11px;padding:4px;background:#f3f4f6;border:1px solid #eceef1}.kf-seg button{height:34px;border-radius:8px;font-weight:500}' +
    '.kf-seg button.is-on{color:#111;background:#fff;box-shadow:0 1px 3px rgba(16,24,40,.12);font-weight:650}' +
    '.kf-seg button.is-on::after{content:"";display:block;height:2px;margin:2px auto 0;width:14px;border-radius:2px;background:#ff5a1f}' +
    '.kf-seg button{display:flex;flex-direction:column;align-items:center;justify-content:center}' +
    '.kf select:focus,.kf input:focus,.kf-combo:focus-within{outline:none;border-color:#ff5a1f;box-shadow:0 0 0 3px rgba(255,90,31,.12)}' +
    /* location combobox */
    '.kf-combo{position:relative;display:flex;align-items:center;gap:8px;border:1px solid #e5e7eb;border-radius:10px;padding:0 10px 0 12px;background:#fff}' +
    '.kf-combo input{flex:1;min-width:0;border:0!important;height:42px!important;padding:0!important;box-shadow:none!important;font-weight:500}' +
    '.kf-combo-badge{font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;background:#fff1eb;color:#ff5a1f;white-space:nowrap}' +
    '.kf-combo-clr{border:0;background:#f3f4f6;color:#6b7280;width:24px;height:24px;border-radius:50%;cursor:pointer;font-size:12px;flex-shrink:0}.kf-combo-clr:hover{background:#e5e7eb;color:#111}' +
    '.kf-combo-list{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:30;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 16px 40px rgba(16,24,40,.16);max-height:340px;overflow:auto;padding:6px}' +
    '.kf-combo-opt{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;border:0;background:none;padding:9px 10px;border-radius:8px;font:inherit;font-size:14px;text-align:left;cursor:pointer;color:#111}' +
    '.kf-combo-opt:hover,.kf-combo-opt.is-active{background:#f5f6f8}.kf-combo-any{font-weight:600;border-bottom:1px solid #f0f1f3;border-radius:8px 8px 0 0;margin-bottom:4px}' +
    '.kf-combo-empty{padding:12px;color:#9ca3af;font-size:14px}' +
    '.kf-kind{font-size:11px;font-weight:600;padding:2px 7px;border-radius:5px;background:#f3f4f6;color:#6b7280;flex-shrink:0}' +
    '.kf-kind--metro{background:#eff6ff;color:#2563eb}.kf-kind--region{background:#fff1eb;color:#ea580c}.kf-kind--settlement{background:#f0fdf4;color:#16a34a}.kf-kind--landmark{background:#faf5ff;color:#9333ea}' +
    /* number inputs with unit */
    '.kf-range{gap:8px}.kf-num{position:relative;display:flex;align-items:center;flex:1;min-width:110px}' +
    '.kf-num input{width:100%!important;height:44px;border-radius:10px;padding:0 34px 0 14px!important;font-weight:500;font-variant-numeric:tabular-nums}' +
    '.kf-unit{position:absolute;right:12px;color:#9ca3af;font-size:13px;font-weight:600;pointer-events:none}.kf-dash{color:#d1d5db}' +
    '.kr-srcbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 14px}' +
    '.kr-src-l{font-size:12px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.4px;margin-right:2px}' +
    '.kr-src{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid #e5e7eb;border-radius:99px;background:#fff;font:inherit;font-size:13px;color:#374151;cursor:pointer}' +
    '.kr-src b{font-size:12px;font-weight:700;color:#9ca3af;font-variant-numeric:tabular-nums}' +
    '.kr-src:hover{border-color:#111}.kr-src.is-on{background:#111;border-color:#111;color:#fff}.kr-src.is-on b{color:#d1d5db}' +
    '.kc-src{font-size:11px;font-weight:600;color:#6b7280;background:#f3f4f6;padding:2px 8px;border-radius:99px}' +
    '.kf-presets{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}' +
    '.kf-preset{height:30px;padding:0 12px;border:1px solid #e5e7eb;border-radius:99px;background:#fff;font:inherit;font-size:13px;font-weight:500;color:#374151;cursor:pointer;font-variant-numeric:tabular-nums}' +
    '.kf-preset:hover{border-color:#ff5a1f;color:#ff5a1f}.kf-preset.is-on{background:#fff1eb;border-color:#ff5a1f;color:#ff5a1f;font-weight:650}' +
    '.kf-actions{padding-top:12px}.kf-more{display:inline-flex;align-items:center;gap:6px;color:#374151}.kf-more:hover{color:#111}' +
    '@media(max-width:900px){.kf-row1{grid-template-columns:1fr 1fr}.kf-row1 .kf-grow{grid-column:1/-1}}' +
    '@media(max-width:640px){.kf-row1{grid-template-columns:1fr}.kf-price{min-width:0}}';

  var CARD_CSS =
    '.kr-grid{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:18px}' +
    '.kc{display:flex;flex-direction:column;background:#fff;border-radius:16px;overflow:hidden;color:#111827;text-decoration:none;' +
    'border:1px solid #eceef1;transition:transform .18s ease,box-shadow .18s ease,border-color .18s}' +
    '.kc:hover{transform:translateY(-4px);box-shadow:0 14px 34px rgba(17,24,39,.12);border-color:transparent}' +
    '.kc.is-vip{border-color:#c4b5fd;box-shadow:0 0 0 1px #c4b5fd}' +
    '.kc-pic{position:relative;aspect-ratio:4/3;background:linear-gradient(135deg,#f3f4f6,#e5e7eb);overflow:hidden}' +
    '.kc-pic img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .4s ease}' +
    '.kc:hover .kc-pic img{transform:scale(1.05)}' +
    '.kc-pic::after{content:"";position:absolute;inset:auto 0 0 0;height:55%;background:linear-gradient(to top,rgba(0,0,0,.72),rgba(0,0,0,0));pointer-events:none}' +
    '.kc-ph{display:none;position:absolute;inset:0;margin:auto;width:44px;height:44px;color:#9ca3af}' +
    '.kc-pic.no-img .kc-ph{display:block}.kc-pic.no-img::after{opacity:.6}' +
    '.kc-tags{position:absolute;top:10px;left:10px;display:flex;gap:6px;flex-wrap:wrap;z-index:1}' +
    '.kc-tag{background:rgba(255,255,255,.94);color:#111827;font-size:11px;font-weight:700;padding:4px 8px;border-radius:7px;backdrop-filter:blur(4px)}' +
    '.kc-tag--vip{background:#7c3aed;color:#fff}.kc-tag--owner{background:#16a34a;color:#fff}' +
    '.kc-deal{position:absolute;top:10px;right:10px;z-index:1;font-size:11px;font-weight:700;padding:4px 9px;border-radius:7px;background:#111827;color:#fff}' +
    '.kc-deal.is-rent{background:#2563eb}' +
    '.kc-pricebox{position:absolute;left:14px;right:14px;bottom:12px;z-index:1;color:#fff;display:flex;align-items:baseline;justify-content:space-between;gap:8px}' +
    '.kc-price{font-size:22px;font-weight:800;letter-spacing:-.4px;text-shadow:0 1px 8px rgba(0,0,0,.3)}' +
    '.kc-cur{font-size:16px;font-weight:700}.kc-per{font-size:13px;font-weight:500;opacity:.85;margin-left:2px}' +
    '.kc-ppm{font-size:12px;font-weight:600;opacity:.9;white-space:nowrap}' +
    '.kc-body{padding:14px 16px 14px;display:flex;flex-direction:column;gap:9px;flex:1}' +
    '.kc-title{font-size:15px;font-weight:650;line-height:1.3}' +
    '.kc-facts{display:flex;flex-wrap:wrap;gap:6px}' +
    '.kc-fact{display:inline-flex;align-items:center;gap:5px;background:#f5f6f8;border-radius:8px;padding:5px 9px;font-size:13px;font-weight:550;color:#374151}' +
    '.kc-ic{display:inline-flex;width:15px;height:15px;color:#9ca3af;flex-shrink:0}.kc-ic svg{width:100%;height:100%}' +
    '.kc-loc{display:flex;gap:6px;align-items:flex-start;font-size:13px;color:#4b5563;line-height:1.35}' +
    '.kc-loc .kc-ic{color:#ff5a1f;margin-top:1px}' +
    '.kc-loc span:last-child{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.kc-desc{margin:0;font-size:13px;color:#6b7280;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}' +
    '.kc-foot{margin-top:auto;padding-top:10px;border-top:1px solid #f0f1f3;display:flex;align-items:center;gap:6px;font-size:12px;color:#6b7280}' +
    '.kc-date{display:inline-flex;align-items:center;gap:5px;margin-right:auto}.kc-date .kc-ic{width:13px;height:13px}' +
    '.kc-pill{background:#fff1eb;color:#ea580c;font-weight:600;padding:3px 8px;border-radius:99px}' +
    '.kc-pill--muted{background:#f3f4f6;color:#6b7280}' +
    '.kr-skel{height:380px;border-radius:16px}' +
    '@media(max-width:640px){.kr-grid{grid-template-columns:1fr 1fr;gap:10px}.kc-body{padding:10px;gap:7px}' +
    '.kc-price{font-size:17px}.kc-ppm,.kc-desc{display:none}.kc-fact{padding:3px 6px;font-size:12px}.kc-title{font-size:13px}}' +
    '@media(max-width:380px){.kr-grid{grid-template-columns:1fr}}';

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function btn(label, fn) {
    var b = mk('button', 'kr-btn', label);
    b.type = 'button';
    b.onclick = function () { fn(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    return b;
  }

  function injectResultsCss() {
    if (document.getElementById('kub-results-css')) return;
    var st = document.createElement('style');
    st.id = 'kub-results-css';
    st.textContent =
      '.kf{background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(16,24,40,.08);padding:16px;margin-top:20px;display:flex;flex-direction:column;gap:14px}' +
      '.kf-row{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end}' +
      '.kf-field{display:flex;flex-direction:column;gap:6px;min-width:0}.kf-grow{flex:1;min-width:200px}' +
      '.kf-label{font-size:12px;font-weight:600;color:#6b7280;min-height:15px}' +
      '.kf select,.kf input{height:40px;border:1px solid #e5e7eb;border-radius:9px;padding:0 10px;font:inherit;font-size:14px;background:#fff;color:#111;box-sizing:border-box}' +
      '.kf select:focus,.kf input:focus{outline:none;border-color:#ff5a1f}' +
      '.kf-seg{display:inline-flex;background:#f3f4f6;border-radius:10px;padding:3px;gap:2px}' +
      '.kf-seg button{height:34px;min-width:38px;padding:0 12px;border:0;border-radius:8px;background:transparent;font:inherit;font-size:14px;color:#4b5563;cursor:pointer;white-space:nowrap}' +
      '.kf-seg button:hover{color:#111}.kf-seg button.is-on{background:#fff;color:#ff5a1f;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}' +
      '.kf-range{display:flex;align-items:center;gap:6px}.kf-range input{width:96px}.kf-range span{color:#9ca3af}' +
      '.kf-check{display:inline-flex;align-items:center;height:40px;font-size:14px;cursor:pointer;white-space:nowrap}.kf-check input{height:auto;width:16px}' +
      '.kf-actions{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #f0f1f3;padding-top:10px}' +
      '.kf-more,.kf-reset{border:0;background:none;font:inherit;font-size:14px;font-weight:600;cursor:pointer;padding:4px 0}' +
      '.kf-more{color:#111}.kf-reset{color:#ff5a1f}' +
      '.kf-sort{width:auto;flex:0 0 auto;height:38px;border:1px solid #e5e7eb;border-radius:9px;padding:0 10px;font:inherit;font-size:14px;background:#fff}' +
      '.kr-grid.is-loading{opacity:.5;pointer-events:none;transition:opacity .15s}' +
      '.kr-empty-t{font-size:17px;font-weight:600;color:#111;margin-bottom:4px}.kr-empty .kr-btn{margin-top:14px}' +
      '.kr-btn.is-on{background:#111;color:#fff;border-color:#111}.kr-btn:disabled{opacity:.4;cursor:default}.kr-nav span{color:#9ca3af}' +
      '@media(max-width:640px){.kf{padding:14px}.kf-row{flex-direction:column;flex-wrap:nowrap;align-items:stretch}.kf-field{width:100%}.kf-seg button{min-width:0;padding:0 6px}.kf-seg{display:flex}.kf-seg button{flex:1}.kf-range input{flex:1;width:auto;min-width:0}}' +
      '.kr-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:20px 0 12px}' +
      '.kr-chips{display:flex;flex-wrap:wrap;gap:6px}.kr-chip{background:#fff1eb;color:#ff5a1f;border-radius:99px;padding:4px 12px;font-size:13px;font-weight:600}' +
      '.kr-count{color:#6b7280;font-size:14px}' +
      '.kr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}' +
      '.kr-card{display:flex;flex-direction:column;background:#fff;border-radius:12px;overflow:hidden;color:#111;text-decoration:none;' +
      'box-shadow:0 1px 3px rgba(16,24,40,.1);transition:transform .15s,box-shadow .15s}' +
      '.kr-card:hover{transform:translateY(-3px);box-shadow:0 8px 24px rgba(16,24,40,.14)}.kr-card.is-vip{outline:2px solid #7c3aed}' +
      '.kr-pic{position:relative;aspect-ratio:4/3;background:#e5e7eb}.kr-pic img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.kr-vip,.kr-deal{position:absolute;top:8px;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;color:#fff}' +
      '.kr-vip{left:8px;background:#7c3aed}.kr-deal{right:8px;background:rgba(0,0,0,.6)}' +
      '.kr-body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:3px;font-size:13px}' +
      '.kr-price{font-size:18px;font-weight:700}.kr-props{font-weight:500}.kr-cat,.kr-meta{color:#6b7280;font-size:12px}' +
      '.kr-loc{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.kr-skel{height:300px;background:linear-gradient(90deg,#eee 25%,#f6f6f6 50%,#eee 75%);background-size:200% 100%;animation:krs 1.2s infinite}' +
      '@keyframes krs{to{background-position:-200% 0}}' +
      '.kr-empty{grid-column:1/-1;padding:40px;text-align:center;color:#6b7280}' +
      '.kr-nav{display:flex;gap:8px;align-items:center;justify-content:center;margin:24px 0}' +
      '.kr-btn{height:40px;min-width:40px;padding:0 12px;border:1px solid #e5e7eb;border-radius:9px;background:#fff;cursor:pointer;font:inherit}' +
      '.kr-src{color:#ff5a1f;font-weight:600;text-decoration:none;margin-left:8px;word-break:break-all}';
    st.textContent += CARD_CSS + PANEL_CSS +
      '.kc-fav{position:absolute;right:10px;bottom:52px;z-index:2;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;' +
      'background:rgba(255,255,255,.92);color:#9ca3af;font-size:18px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15);transition:transform .15s,color .15s}' +
      '.kc-fav:hover{transform:scale(1.1)}.kc-fav.is-on{color:#ef4444}' +
      '.kr-barright{display:flex;gap:8px;align-items:center}' +
      '.kr-favbtn{height:38px;padding:0 14px;border:1px solid #e5e7eb;border-radius:9px;background:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;color:#111}' +
      '.kr-favbtn:hover{border-color:#ef4444;color:#ef4444}' +
      '.kr-more{min-width:220px;height:46px;font-weight:600;background:#111;color:#fff;border-color:#111}.kr-more:hover{background:#ff5a1f;border-color:#ff5a1f}' +
      '.kf-mtoggle{display:none}' +
      '.kr-stats{display:flex;flex-wrap:wrap;gap:10px;margin:-4px 0 14px}' +
      '.kr-stat{background:#fff;border:1px solid #eceef1;border-radius:12px;padding:8px 14px;display:flex;flex-direction:column;gap:2px}' +
      '.kr-stat-l{font-size:11px;font-weight:600;color:#6b7280;text-transform:uppercase;letter-spacing:.3px}.kr-stat b{font-size:15px}' +
      '.kr-stat-note{width:100%;font-size:12px;color:#6b7280}' +
      '.kc-tag--deal{background:#16a34a;color:#fff}' +
      '.kc-cmp{position:absolute;right:50px;bottom:52px;z-index:2;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.92);color:#6b7280;font-size:16px;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}' +
      '.kc-cmp.is-on{background:#2563eb;color:#fff}' +
      '.kr-alertbtn{height:38px;padding:0 14px;border:0;border-radius:9px;background:#ff5a1f;color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap}.kr-alertbtn:hover{background:#e94c14}.kr-alertbtn:disabled{opacity:.6}' +
      '.kr-sharebtn{height:38px;padding:0 14px;border:1px solid #e5e7eb;border-radius:9px;background:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap}' +
      '.kr-sharepop{position:absolute;right:0;top:44px;z-index:40;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:6px;display:flex;flex-direction:column;min-width:190px}' +
      '.kr-sharepop button{border:0;background:none;text-align:left;padding:10px 12px;border-radius:8px;font:inherit;font-size:14px;cursor:pointer}.kr-sharepop button:hover{background:#f3f4f6}' +
      '.kr-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);opacity:0;background:#111;color:#fff;padding:10px 18px;border-radius:10px;font-size:14px;z-index:100;transition:all .2s}.kr-toast.is-in{opacity:1;transform:translate(-50%,0)}' +
      '.kr-cmpbar{position:fixed;left:50%;bottom:16px;transform:translate(-50%,120px);z-index:60;background:#111;color:#fff;border-radius:14px;padding:10px 10px 10px 18px;display:flex;align-items:center;gap:10px;box-shadow:0 12px 32px rgba(0,0,0,.3);transition:transform .2s;font-size:14px}' +
      '.kr-cmpbar.is-on{transform:translate(-50%,0)}' +
      '.kr-cmpbar button{height:36px;padding:0 14px;border-radius:9px;border:0;font:inherit;font-weight:600;cursor:pointer}' +
      '.kr-cmp-clr{background:transparent;color:#d1d5db}.kr-cmp-view{background:#ff5a1f;color:#fff}.kr-cmp-view:disabled{opacity:.5;cursor:default}' +
      '.kr-modal{position:fixed;inset:0;z-index:90;background:rgba(17,24,39,.55);display:grid;place-items:center;padding:16px}' +
      '.kr-modal-box{background:#fff;border-radius:16px;max-width:1000px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden}' +
      '.kr-modal-head{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #eceef1}.kr-modal-head h3{margin:0}' +
      '.kr-modal-x{border:0;background:none;font-size:18px;cursor:pointer}' +
      '.kr-cmp-wrap{overflow:auto}.kr-cmp-table{border-collapse:collapse;width:100%;font-size:14px}' +
      '.kr-cmp-table th{text-align:left;color:#6b7280;font-weight:600;padding:10px 14px;white-space:nowrap;background:#fafafa;position:sticky;left:0}' +
      '.kr-cmp-table td{padding:10px 14px;border-left:1px solid #f0f1f3;min-width:180px;vertical-align:top}' +
      '.kr-cmp-table tr+tr td,.kr-cmp-table tr+tr th{border-top:1px solid #f0f1f3}' +
      '.kr-cmp-table img{width:100%;max-width:220px;aspect-ratio:4/3;object-fit:cover;border-radius:10px}' +
      '.kr-best{color:#16a34a;font-weight:700}.kr-odd{color:#9ca3af}' +
      '@media(max-width:640px){' +
      '.kf-mtoggle{display:flex;align-items:center;justify-content:center;gap:6px;height:44px;border:0;border-radius:10px;background:#111;color:#fff;font:inherit;font-weight:600;font-size:15px;cursor:pointer}' +
      '.kf:not(.is-open) > :not(.kf-mtoggle){display:none!important}' +
      '.kf:not(.is-open){padding:8px;gap:0}' +
      '.kr-head{flex-wrap:wrap;gap:8px}.kr-count{width:100%}.kr-barright{width:100%}.kr-barright .kf-sort{flex:1;max-width:none}' +
      '.kr-barright{flex-wrap:wrap}.kr-alertbtn{flex:1}' +
      '.kc-fav{width:30px;height:30px;font-size:16px;bottom:46px}.kc-cmp{width:30px;height:30px;font-size:14px;bottom:46px;right:44px}.kr-sharebtn{padding:0 10px}}' +
      '.kr-favbtn{white-space:nowrap}';
    document.head.appendChild(st);
  }

  /** Browser: attaches a live assistant dropdown to an input. */
  function attach(selector, opts) {
    opts = opts || {};
    var target = opts.target || '_blank';
    var input = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!input) throw new Error('KubSearch.attach: input tapılmadı');
    input.setAttribute('autocomplete', 'off');

    if (!document.getElementById('kub-search-css')) {
      var st = document.createElement('style');
      st.id = 'kub-search-css';
      st.textContent =
        '.kub-wrap{position:relative;width:100%}' +
        '.kub-box{position:absolute;left:0;right:0;top:calc(100% + 6px);background:#fff;border:1px solid #e5e7eb;border-radius:12px;' +
        'box-shadow:0 12px 32px rgba(0,0,0,.14);padding:8px;z-index:9999;font:14px system-ui,sans-serif;color:#111}' +
        '.kub-head{font-size:11px;font-weight:600;color:#6b7280;padding:8px 8px 4px;text-transform:uppercase;letter-spacing:.4px}' +
        '.kub-chips{display:flex;flex-wrap:wrap;gap:6px;padding:4px 8px 8px}' +
        '.kub-chip{background:#fff1eb;color:#ff5a1f;border-radius:99px;padding:3px 10px;font-size:12px;font-weight:600}' +
        '.kub-item{display:flex;align-items:center;gap:8px;width:100%;padding:8px;border:0;background:none;border-radius:8px;' +
        'color:#111;text-decoration:none;text-align:left;cursor:pointer;font:inherit}' +
        '.kub-item:hover,.kub-item.is-active{background:#f4f5f7}' +
        '.kub-ico{color:#9ca3af;flex-shrink:0;width:16px;text-align:center}' +
        '.kub-item b{font-weight:600}' +
        '.kub-link .kub-txt{display:flex;flex-direction:column;min-width:0}' +
        '.kub-url{font-size:12px;color:#ff5a1f;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.kub-sep{height:1px;background:#eef0f3;margin:6px 0}';
      document.head.appendChild(st);
    }

    var wrap = document.createElement('div');
    wrap.className = 'kub-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    var box = document.createElement('div');
    box.className = 'kub-box';
    box.hidden = true;
    wrap.appendChild(box);

    var rows = [], active = -1;

    function el(tag, cls, text) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    }

    // Bold the part the user has not typed yet.
    function phraseNode(phrase, typed) {
      var span = el('span');
      var t = typed.trim();
      if (t && phrase.toLocaleLowerCase('az').indexOf(t.toLocaleLowerCase('az')) === 0) {
        span.appendChild(document.createTextNode(phrase.slice(0, t.length)));
        span.appendChild(el('b', null, phrase.slice(t.length)));
      } else span.textContent = phrase;
      return span;
    }

    function pick(row) {
      if (row.type === 'phrase') {
        input.value = row.value + ' ';
        input.focus();
        render();
        if (opts.results) showResults(opts.results, row.value, opts);
      } else if (opts.results) {
        box.hidden = true;
        input.blur();
        showResults(opts.results, input.value, Object.assign({}, opts, { intent: row.intent, page: 1 }));
      }
    }

    function render() {
      var q = input.value;
      rows = []; active = -1;
      box.innerHTML = '';

      // What we understood
      if (q.trim().length >= 2) {
        box.appendChild(el('div', 'kub-head', 'Axtardığınız'));
        var chips = el('div', 'kub-chips');
        describe(q).forEach(function (c) { chips.appendChild(el('span', 'kub-chip', c)); });
        box.appendChild(chips);
      }

      // Recent searches (empty box)
      var rec = q.trim() ? [] : recentSearches();
      if (rec.length) {
        box.appendChild(el('div', 'kub-head', 'Son axtarışlar'));
        rec.forEach(function (s0) {
          var b0 = el('button', 'kub-item');
          b0.type = 'button';
          b0.appendChild(el('span', 'kub-ico', '🕘'));
          b0.appendChild(el('span', null, s0));
          b0.addEventListener('mousedown', function (e) { e.preventDefault(); input.value = s0; box.hidden = true; if (opts.results) showResults(opts.results, s0, opts); });
          box.appendChild(b0);
          rows.push({ type: 'phrase', value: s0, node: b0 });
        });
        var clr = el('button', 'kub-clear', 'Tarixçəni təmizlə');
        clr.type = 'button';
        clr.addEventListener('mousedown', function (e) { e.preventDefault(); store(RECENT_KEY, []); render(); });
        box.appendChild(clr);
      }

      // Phrase suggestions
      var sug = suggest(q);
      if (sug.length) {
        box.appendChild(el('div', 'kub-head', q.trim() ? 'Dəqiqləşdirin' : 'Populyar axtarışlar'));
        sug.forEach(function (s) {
          var b = el('button', 'kub-item');
          b.type = 'button';
          b.appendChild(el('span', 'kub-ico', '🔍'));
          b.appendChild(phraseNode(s, q));
          b.addEventListener('mousedown', function (e) { e.preventDefault(); pick({ type: 'phrase', value: s }); });
          box.appendChild(b);
          rows.push({ type: 'phrase', value: s, node: b });
        });
      }

      // Result-variant rows (shown only when results render on this page)
      if (opts.results && q.trim().length >= 2) {
        box.appendChild(el('div', 'kub-sep'));
        box.appendChild(el('div', 'kub-head', 'Nəticələrə bax'));
        links(q).forEach(function (l) {
          // With an on-page results area the row is a plain button: no URL anywhere.
          var a = el('button', 'kub-item kub-link');
          a.type = 'button';
          a.appendChild(el('span', 'kub-ico', '→'));
          var txt = el('span', 'kub-txt');
          txt.appendChild(el('span', null, l.title));
          a.appendChild(txt);
          box.appendChild(a);
          var row = { type: 'link', value: l.title, intent: l.intent, title: l.title, node: a };
          a.addEventListener('mousedown', function (e) { if (opts.results) { e.preventDefault(); pick(row); } });
          a.addEventListener('click', function (e) { if (opts.results) e.preventDefault(); });
          rows.push(row);
        });
      }

      box.hidden = rows.length === 0;
      if (typeof opts.onChange === 'function') opts.onChange({ query: q, intent: parse(q), links: links(q) });
    }

    function highlight() {
      rows.forEach(function (r, i) { r.node.classList.toggle('is-active', i === active); });
    }

    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    input.addEventListener('blur', function () { setTimeout(function () { box.hidden = true; }, 150); });
    input.addEventListener('keydown', function (e) {
      if (box.hidden || !rows.length) return;
      if (e.key === 'ArrowDown') { active = (active + 1) % rows.length; highlight(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { active = (active - 1 + rows.length) % rows.length; highlight(); e.preventDefault(); }
      else if (e.key === 'Tab' && rows[0].type === 'phrase') { pick(rows[Math.max(active, 0)].type === 'phrase' ? rows[Math.max(active, 0)] : rows[0]); e.preventDefault(); }
      else if (e.key === 'Enter') {
        // Enter on a highlighted row picks it; otherwise runs the search.
        if (active < 0 && opts.results) { box.hidden = true; showResults(opts.results, input.value, opts); e.preventDefault(); return; }
        var row = active >= 0 ? rows[active] : rows.filter(function (r) { return r.type === 'link'; })[0];
        if (row) pick(row);
        e.preventDefault();
      } else if (e.key === 'Escape') box.hidden = true;
    });
  }

  var api = { parse: parse, links: links, suggest: suggest, describe: describe, marketStats: marketStats, ppm: ppm, arendaParams: arendaParams, tapParams: tapParams, ipotekaParams: ipotekaParams, binamParams: binamParams, unvanParams: unvanParams, evvParams: evvParams, vipemlakParams: vipemlakParams, tezbazarParams: tezbazarParams, evonlineParams: evonlineParams, filterForIntent: filterForIntent, attach: attach, showResults: showResults };

  // Always expose on window in browsers (bundlers may also treat this file as CommonJS).
  if (typeof window !== 'undefined') window.KubSearch = api;
  else if (root) root.KubSearch = api;
  if (typeof module === 'object' && module.exports) module.exports = api;

  // CLI
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    var q = process.argv.slice(2).join(' ');
    if (!q) { console.log('İstifadə: node kub-search.js "2 otaqlı kirayə ucuz"'); process.exit(1); }
    console.log('Axtardığınız:', describe(q).join(' · '));
    console.log('Təkliflər:', suggest(q).join(' | '));
    var r0 = parse(q);
    console.log('arenda.az:', arendaParams(r0).map(function (kv) { return kv.join('='); }).join('&'));
    console.log('ipoteka:  ', ipotekaParams(r0).map(function (kv) { return kv.join('='); }).join('&'));
    console.log('binam.az: ', binamParams(r0).map(function (kv) { return kv.join('='); }).join('&'));
    console.log('tap.az:   ', tapParams(r0).map(function (kv) { return kv.join('='); }).join('&'));
  }
})(typeof self !== 'undefined' ? self : this);
