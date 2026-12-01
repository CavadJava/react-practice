import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { nf } from '../credit.js';
import CreditCalculator from './CreditCalculator.jsx';
import './credit.css';
import './landing.css';

const STATUS = { new: 'Göndərildi', processing: 'Baxılır', closed: 'Bağlanıb' };

const FAQ = [
  ['Masinbaz.az kredit verir?', 'Xeyr. Biz kredit təşkilatı deyilik. Kalkulyator aylıq ödənişi təxmini hesablamağa kömək edir, kredit sorğusu isə sizin istəyinizi satıcıya çatdırır. Şərtlər satıcı və kredit verən təşkilatla razılaşdırılır.'],
  ['Hesablanan faiz dəqiqdir?', 'Xeyr, təxminidir və saytın ayarlarındakı orta dəyərdən başlayır. Bankın təklifini bildiyiniz halda “illik faiz” sahəsini dəyişib özünüz müqayisə edə bilərsiniz.'],
  ['“Kredit” nişanı nə deməkdir?', 'Satıcı elanda kreditlə və ya hissə-hissə satışa hazır olduğunu göstərib. Nişansız elanlarda da satıcıdan soruşa bilərsiniz.'],
  ['Sorğudan sonra nə baş verir?', 'Sorğu satıcıya söhbət mesajı kimi gedir: qiymət, ilkin ödəniş, müddət və təxmini aylıq ödəniş yazılır. Cavabı Mesajlar bölməsində görürsünüz. Eyni elana 24 saatda bir sorğu göndərmək olar.'],
];

export default function CreditPage() {
  const { user } = useAuth();
  const [reqs, setReqs] = useState(null);
  useEffect(() => {
    const prev = document.title;
    document.title = 'Avtomobil krediti kalkulyatoru — Masinbaz.az';
    return () => { document.title = prev; };
  }, []);
  useEffect(() => {
    if (!user) { setReqs(null); return; }
    fetch('/api/me/credit-requests', { credentials: 'include' }).then((r) => (r.ok ? r.json() : { items: [] })).then((d) => setReqs(d.items)).catch(() => setReqs([]));
  }, [user]);

  return (
    <div className="cp">
      <header className="cp-hero">
        <span className="lp-eyebrow">Kredit kalkulyatoru</span>
        <h1>Avtomobili <span>kreditlə</span> almaq</h1>
        <p>İlkin ödənişi və müddəti seçin, aylıq ödənişi dərhal görün. Bəyəndiyiniz elanda isə satıcıya kredit sorğusu göndərin.</p>
      </header>

      <div className="cp-grid">
        <section className="cp-card" aria-label="Kredit kalkulyatoru">
          <h2>💳 Hesabla</h2>
          <CreditCalculator />
        </section>

        <div className="cp-side">
          <section className="cp-card">
            <h2>Necə işləyir?</h2>
            <ol className="cp-steps">
              <li><b>Maşın seçin</b><span><Link to="/elanlar?credit=1" className="linkbtn">“Kredit” nişanlı elanlara</Link> baxın və ya istənilən elanı açın.</span></li>
              <li><b>Hesablayın</b><span>Elan səhifəsində “Kreditlə al” bölməsi qiyməti özü götürür.</span></li>
              <li><b>Sorğu göndərin</b><span>Satıcıya qiymət, ilkin ödəniş və müddətlə birlikdə mesaj gedir, cavabı söhbətdə alırsınız.</span></li>
            </ol>
          </section>

          {user && reqs && reqs.length > 0 && (
            <section className="cp-card">
              <h2>Mənim sorğularım</h2>
              <ul className="cp-reqs">
                {reqs.map((r) => (
                  <li key={r.id}>
                    <Link to={`/elan/${r.listing_id}`}>{r.title}</Link>
                    <small>{nf(r.price_azn)} ₼ · ilkin {nf(r.down_azn)} ₼ · {r.term_months} ay · ~{nf(r.monthly_azn)} ₼/ay</small>
                    <span className={'cp-st ' + r.status}>{STATUS[r.status] || r.status}</span>
                    {r.conversation_id && <Link to={`/mesajlar?c=${r.conversation_id}`} className="small">Söhbətə keç →</Link>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="cp-card">
            <h2>Kredit götürməzdən əvvəl</h2>
            <ul className="cp-tips">
              <li>Aylıq ödənişi gəlirinizin yarısından çox etməyin.</li>
              <li>Müqavilədə yalnız aylıq deyil, <b>kreditin cəmi</b> və bütün komissiyalara baxın.</li>
              <li>Uzun müddət aylığı azaldır, amma faiz ödənişini xeyli artırır — kalkulyatorda “Faiz ödənişi” sətrini müqayisə edin.</li>
              <li>Əvvəlcədən pul köçürməyin, avtomobilə yerində baxın.</li>
            </ul>
          </section>
        </div>
      </div>

      <section className="lp-faq-wrap" style={{ margin: '36px auto 0' }}>
        <header className="lp-sec-head center"><h2>Suallar</h2></header>
        <div className="lp-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
    </div>
  );
}
