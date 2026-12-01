import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useRefData } from '../hooks.js';

const EMPTY = { title: '', description: '', price: '', category: '', city: '', condition: 'used', sellerName: '', sellerPhone: '' };

export default function NewListing() {
  const ref = useRefData();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [fatal, setFatal] = useState('');

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFatal('');
    try {
      const l = await api.create({ ...form, price: Number(form.price) || 0 });
      navigate(`/elan/${l.id}`);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setFatal(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const err = (k) => errors[k] && <span className="field__error">{errors[k]}</span>;

  return (
    <form className="panel form" onSubmit={submit} noValidate>
      <h1>Yeni elan yerləşdir</h1>
      {fatal && <div className="alert">{fatal}</div>}

      <div className="field">
        <label htmlFor="title">Başlıq</label>
        <input id="title" value={form.title} onChange={set('title')} maxLength={100} placeholder="Məs: iPhone 14, 128GB" />
        {err('title')}
      </div>

      <div className="form__row">
        <div className="field">
          <label htmlFor="category">Kateqoriya</label>
          <select id="category" value={form.category} onChange={set('category')}>
            <option value="">Seçin</option>
            {ref.data?.categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          {err('category')}
        </div>
        <div className="field">
          <label htmlFor="city">Şəhər</label>
          <select id="city" value={form.city} onChange={set('city')}>
            <option value="">Seçin</option>
            {ref.data?.cities.map((c) => <option key={c}>{c}</option>)}
          </select>
          {err('city')}
        </div>
      </div>

      <div className="form__row">
        <div className="field">
          <label htmlFor="price">Qiymət, ₼</label>
          <input id="price" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, '') })} />
          {err('price')}
        </div>
        <div className="field">
          <label>Vəziyyəti</label>
          <div className="segmented">
            {[['new', 'Yeni'], ['used', 'İşlənmiş']].map(([v, l]) => (
              <button type="button" key={v} className={form.condition === v ? 'is-active' : ''} onClick={() => setForm({ ...form, condition: v })}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="field">
        <label htmlFor="description">Təsvir</label>
        <textarea id="description" rows={5} value={form.description} onChange={set('description')} maxLength={3000} />
        {err('description')}
      </div>

      <div className="form__row">
        <div className="field">
          <label htmlFor="sellerName">Adınız</label>
          <input id="sellerName" value={form.sellerName} onChange={set('sellerName')} />
          {err('sellerName')}
        </div>
        <div className="field">
          <label htmlFor="sellerPhone">Telefon</label>
          <input id="sellerPhone" type="tel" value={form.sellerPhone} onChange={set('sellerPhone')} placeholder="+994 50 000 00 00" />
          {err('sellerPhone')}
        </div>
      </div>

      <button className="btn btn--primary btn--block" disabled={submitting}>
        {submitting ? 'Göndərilir…' : 'Elanı yerləşdir'}
      </button>
    </form>
  );
}
