import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { groupBrands, POPULAR_KEY } from '../brandGroups.js';
import CarCard from './CarCard.jsx';
import BrandLogo from './BrandLogo.jsx';
import CreditCalculator from './CreditCalculator.jsx';
import './landing.css';

// "/" is the landing page; the searchable catalogue lives at "/elanlar". Old deep links such as
// "/?brand=Tesla&model=Cybertruck" (filters in the query string) are forwarded so they keep working.
export default function Landing({ fav }) {
  const [sp] = useSearchParams();
  if ([...sp.keys()].some((k) => k !== 'ref')) return <Navigate to={'/elanlar?' + sp.toString()} replace />;
  return <LandingPage fav={fav} />;
}

import { fmtNum as nf } from '../format.js';

const QUICK = [
  ['⚡ Elektromobillər', 'fuel=electric'],
  ['✨ Yeni maşınlar', 'is_new=1'],
  ['% Kreditlə', 'credit=1'],
  ['⇄ Barter', 'barter=1'],
];

const WHY = [
  ['🛡', 'Yoxlanılmış elanlar', 'Hər elan dərc olunmazdan əvvəl moderator tərəfindən yoxlanılır. Spam, linklər və şübhəli hərəkətlər avtomatik filtrlənir.'],
  ['💬', 'Sayt daxilində yazışma', 'Satıcıya birbaşa saytdan yazın, cavab gələndə bildiriş alın. Şübhəli istifadəçini bir kliklə şikayət edib bloklaya bilərsiniz.'],
  ['📊', 'Bazar qiyməti', 'Hər elanda qiymətin bazara görə necə olduğu göstərilir. Maşınınızın dəyərini “Qiymətləndir” alətində öyrənin.', '/qiymetlendir', 'Qiymətləndir →'],
  ['⭐', 'Ödənişsiz VIP', 'Elanınız təsdiqlənəndə və maşın satılanda bonus xal qazanın, xalla elanı VIP və ya Premium edin.'],
  ['🔌', 'Elektromobillər üçün', 'Şarj stansiyalarının xəritəsi və yanacaq ilə elektrik xərcini müqayisə edən kalkulyator.', '/sarj', 'Şarj xəritəsi →'],
  ['⇆', 'Rahat müqayisə', 'Üç avtomobilə qədər seçib texniki göstəriciləri yan-yana müqayisə edin, bəyəndiklərinizi seçilmişlərdə saxlayın.', '/muqayise', 'Müqayisə et →'],
];

const FAQ = [
  ['Elan yerləşdirmək pulsuzdur?', 'Bəli, elan yerləşdirmək pulsuzdur. Daha çox alıcıya çatmaq istəsəniz, VIP və ya Premium xidmətini qazandığınız bonus xallarla aktivləşdirə bilərsiniz.'],
  ['Elanım nə vaxt saytda görünəcək?', 'Göndərdiyiniz elanı moderator yoxlayır. Təsdiqlənəndə bildiriş alırsınız. Rədd olunarsa, səbəbi göstərilir və düzəldib yenidən göndərə bilərsiniz.'],
  ['Elan saytda nə qədər qalır?', 'Təsdiqdən sonra 30 gün. Müddət bitməzdən 3 gün əvvəl xatırlatma göndərilir, maşın satılıbsa “Ləğv et” düyməsi ilə elanı bağlaya bilərsiniz.'],
  ['Bonus xalları necə qazanıram?', 'Elan təsdiqlənəndə +20, 8 və daha çox şəkli və ətraflı təsviri olan elana +15, maşın satılanda +30, dostunuz qoşulub elan verəndə +100 xal. Xal yalnız yoxlanılan real fəaliyyətə verilir.'],
  ['Fırıldaqçılıqdan necə qorunum?', 'Əvvəlcədən pul köçürməyin, kart məlumatını və SMS kodunu heç kimə göndərməyin, maşına yerində baxın. Şübhəli istifadəçini söhbətdə şikayət edin — moderatorlar yoxlayır.'],
];

function LandingPage({ fav }) {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const brandsQ = useApi(api.brands, []);
  const citiesQ = useApi(api.cities, []);
  const countQ = useApi(() => api.listings({ limit: 1 }), []);
  const vipQ = useApi(() => api.listings({ vip: 1, limit: 4 }), []);
  const newQ = useApi(() => api.listings({ sort: 'date', limit: 8 }), []);

  useEffect(() => {
    const prev = document.title;
    document.title = 'Masinbaz.az — Avtomobil elanları: al, sat, müqayisə et';
    return () => { document.title = prev; };
  }, []);

  const brands = brandsQ.data || [];
  const groups = useMemo(() => groupBrands(brands), [brands]);
  const popular = brands.filter((b) => b.is_popular).sort((a, b) => (b.count || 0) - (a.count || 0) || a.name.localeCompare(b.name));
  const modelsTotal = brands.reduce((n, b) => n + (b.models?.length || 0), 0);
  const total = countQ.data?.total;

  const [f, setF] = useState({ brand: '', model: '', price_max: '' });
  const models = brands.find((b) => b.name === f.brand)?.models || [];
  const search = (e) => {
    e.preventDefault();
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    navigate('/elanlar' + (p.toString() ? '?' + p : ''));
  };

  const vip = vipQ.data?.items || [];
  const vipIds = new Set(vip.map((l) => l.id));
  const fresh = (newQ.data?.items || []).filter((l) => !vipIds.has(l.id)).slice(0, 4);
  const sellHref = user ? '/yeni-elan' : '/giris?mode=qeydiyyat&next=%2Fyeni-elan';

  return (
    <div className="lp">
      {/* ---------- hero ---------- */}
      <section className="lp-hero">
        <div className="container lp-hero-in">
          <span className="lp-eyebrow">Azərbaycanın avtomobil bazarı</span>
          <h1>Avtomobil almaq və satmaq — <span>sadə, təhlükəsiz, pulsuz</span></h1>
          <p className="lp-lead">Yoxlanılmış elanlar, bazar qiyməti ilə müqayisə və satıcı ilə sayt daxilində yazışma. Yeni maşınınızı tapın və ya köhnəsini bir neçə dəqiqəyə satışa çıxarın.</p>

          <form className="lp-search" onSubmit={search} aria-label="Avtomobil axtarışı">
            <label>
              <span>Marka</span>
              <select value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value, model: '' })}>
                <option value="">Bütün markalar</option>
                {groups.map((g) => (
                  <optgroup key={g.key} label={g.key === POPULAR_KEY ? g.label : `— ${g.label} —`}>
                    {g.items.map((b) => <option key={g.key + b.id} value={b.name}>{b.name}{b.count > 0 ? ` (${b.count})` : ''}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              <span>Model</span>
              <select value={f.model} disabled={!f.brand} onChange={(e) => setF({ ...f, model: e.target.value })}>
                <option value="">{f.brand ? 'Bütün modellər' : 'Əvvəl marka seçin'}</option>
                {models.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
              </select>
            </label>
            <label>
              <span>Maksimum qiymət</span>
              <div className="lp-price"><input type="number" inputMode="numeric" min="0" step="500" placeholder="məs. 25 000" value={f.price_max}
                onChange={(e) => setF({ ...f, price_max: e.target.value })} /><i>₼</i></div>
            </label>
            <button className="btn btn-primary lp-go">Axtar</button>
          </form>

          <div className="lp-quick">
            <span>Məşhur axtarışlar:</span>
            {QUICK.map(([t, q]) => <Link key={q} to={'/elanlar?' + q}>{t}</Link>)}
          </div>
          <div className="lp-cta-row">
            <Link to="/elanlar" className="btn btn-ghost">{total != null ? `${nf(total)} elana bax` : 'Bütün elanlara bax'}</Link>
            <Link to={sellHref} className="btn btn-primary">+ Maşınımı satıram</Link>
          </div>
        </div>
      </section>

      {/* ---------- real numbers ---------- */}
      <section className="container lp-stats" aria-label="Saytın göstəriciləri">
        <div><b>{total != null ? nf(total) : '—'}</b><span>aktiv elan</span></div>
        <div><b>{brands.length ? nf(brands.length) : '—'}</b><span>marka kataloqda</span></div>
        <div><b>{modelsTotal ? nf(modelsTotal) : '—'}</b><span>model</span></div>
        <div><b>{citiesQ.data ? citiesQ.data.length : '—'}</b><span>şəhər</span></div>
      </section>

      {/* ---------- popular brands ---------- */}
      {popular.length > 0 && (
        <section className="container lp-sec">
          <header className="lp-sec-head"><h2>Populyar markalar</h2><Link to="/elanlar">Bütün markalar →</Link></header>
          <div className="lp-brands">
            {popular.map((b) => (
              <Link key={b.id} to={'/elanlar?brand=' + encodeURIComponent(b.name)} className="lp-brand">
                <span className="lp-mono"><BrandLogo brand={b} size={30} /></span>
                <b>{b.name}</b>
                <small>{b.count > 0 ? `${b.count} elan` : 'elan yoxdur'}</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ---------- listings ---------- */}
      {vip.length > 0 && (
        <section className="container lp-sec">
          <header className="lp-sec-head"><h2>⭐ VIP və Premium elanlar</h2><Link to="/elanlar?vip=1">Hamısı →</Link></header>
          <div className="grid">{vip.map((l) => <CarCard key={l.id} l={l} fav={fav} />)}</div>
        </section>
      )}
      {fresh.length > 0 && (
        <section className="container lp-sec">
          <header className="lp-sec-head"><h2>Ən son əlavə olunanlar</h2><Link to="/elanlar">Bütün elanlar →</Link></header>
          <div className="grid">{fresh.map((l) => <CarCard key={l.id} l={l} fav={fav} />)}</div>
        </section>
      )}

      {/* ---------- how it works ---------- */}
      <section className="lp-band">
        <div className="container">
          <header className="lp-sec-head center"><h2>Necə işləyir?</h2></header>
          <div className="lp-tracks">
            <div className="lp-track">
              <h3>🔎 Almaq istəyirəm</h3>
              <ol>
                <li><b>Axtarın və süzün</b><span>Marka, qiymət, il, rəng və onlarla filtr. Bazar qiyməti ilə müqayisə “Yaxşı qiymət” nişanında görünür.</span></li>
                <li><b>Müqayisə edin</b><span>Üç maşına qədər seçib göstəriciləri yan-yana baxın.</span></li>
                <li><b>Satıcıya yazın</b><span>“Satıcıya yaz” düyməsi ilə sual verin, razılaşın və maşına yerində baxın.</span></li>
              </ol>
              <Link to="/elanlar" className="btn btn-ghost">Elanlara keç</Link>
            </div>
            <div className="lp-track">
              <h3>💰 Satmaq istəyirəm</h3>
              <ol>
                <li><b>Hesab yaradın</b><span>Teslahubs ID ilə pulsuz qeydiyyat — bir hesab bütün xidmətlərdə işləyir.</span></li>
                <li><b>Elanı yerləşdirin</b><span>Addım-addım forma, şəkillər birbaşa telefondan. Elanın tamlığı faizlə göstərilir.</span></li>
                <li><b>Təsdiq və satış</b><span>Moderator yoxlayır, elan 30 gün saytda qalır. Satanda bonus xal qazanırsınız.</span></li>
              </ol>
              <Link to={sellHref} className="btn btn-primary">Elan yerləşdir</Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- why ---------- */}
      <section className="container lp-sec">
        <header className="lp-sec-head center"><h2>Niyə Masinbaz.az?</h2><p className="muted">Alıcı üçün aydınlıq, satıcı üçün sürət.</p></header>
        <div className="lp-why">
          {WHY.map(([ic, t, d, href, cta]) => (
            <article key={t} className="lp-card">
              <span className="lp-ic" aria-hidden="true">{ic}</span>
              <h3>{t}</h3>
              <p>{d}</p>
              {href && <Link to={href}>{cta}</Link>}
            </article>
          ))}
        </div>
      </section>

      {/* ---------- credit ---------- */}
      <section className="container lp-sec">
        <div className="lp-credit">
          <div className="lp-credit-text">
            <span className="lp-eyebrow">Kredit imkanları</span>
            <h2>Avtomobili <span>kreditlə</span> almaq istəyirsiniz?</h2>
            <p>Aylıq ödənişi dərhal hesablayın, bəyəndiyiniz elanda isə satıcıya kredit sorğusu göndərin. Sorğu qiymət, ilkin ödəniş və müddətlə birlikdə söhbət mesajı kimi çatır.</p>
            <ul>
              <li>İlkin ödəniş, müddət və faizi özünüz dəyişin</li>
              <li>Faiz ödənişi və kreditin cəmi aydın görünür</li>
              <li>“Kredit” nişanlı elanlar ayrıca süzülür</li>
            </ul>
            <div className="lp-cta-row" style={{ justifyContent: 'flex-start' }}>
              <Link to="/kredit" className="btn btn-primary">Kredit kalkulyatoru</Link>
              <Link to="/elanlar?credit=1" className="btn btn-ghost">Kreditlə satılanlar</Link>
            </div>
          </div>
          <div className="lp-credit-calc"><CreditCalculator compact /></div>
        </div>
      </section>

      {/* ---------- invite ---------- */}
      <section className="container">
        <div className="lp-invite">
          <div>
            <h2>🎁 Dostunu dəvət et, <span>+100 xal</span> qazan</h2>
            <p>Dostunuz sizin linklə qoşulub ilk elanı təsdiqlənəndə siz +100, o isə +30 bonus xal alır. Xalla elanı VIP və ya Premium edə bilərsiniz.</p>
          </div>
          {ready && (user
            ? <Link to="/elanlarim" className="btn btn-primary">Dəvət linkimi götür</Link>
            : <Link to="/giris?mode=qeydiyyat" className="btn btn-primary">Qeydiyyatdan keç</Link>)}
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section className="container lp-sec lp-faq-wrap">
        <header className="lp-sec-head center"><h2>Tez-tez verilən suallar</h2></header>
        <div className="lp-faq">
          {FAQ.map(([q, a]) => (
            <details key={q}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </section>

      {/* ---------- final call ---------- */}
      <section className="container">
        <div className="lp-final">
          <h2>Maşınınızı bu gün satışa çıxarın</h2>
          <p>Elan yerləşdirmək pulsuzdur və bir neçə dəqiqə çəkir.</p>
          <div className="lp-cta-row">
            <Link to={sellHref} className="btn lp-final-btn">+ Elan yerləşdir</Link>
            <Link to="/elanlar" className="btn lp-final-ghost">Elanlara bax</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
