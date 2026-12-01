import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './ev.css';
import { chargers, SAMPLE_NOTE } from '../data/chargers.js';

export default function ChargingMap() {
  const ref = useRef(null);
  useEffect(() => {
    const map = L.map(ref.current).setView([40.4093, 49.8671], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    chargers.forEach((c) => {
      L.circleMarker([c.lat, c.lng], { radius: 9, color: c.type === 'DC' ? '#d9480f' : '#1971c2', fillOpacity: 0.8 })
        .addTo(map)
        .bindPopup(`<b>${c.name}</b><br>${c.type} · ${c.kw} kW<br><i>${SAMPLE_NOTE}</i>`);
    });
    return () => map.remove();
  }, []);
  return (
    <div className="ev-page">
      <h1>Şarj xəritəsi</h1>
      <div className="ev-note">⚠ {SAMPLE_NOTE}. Nöqtələr real stansiyaları göstərmir.</div>
      <p className="ev-muted">Narıncı — DC (sürətli), göy — AC.</p>
      <div ref={ref} className="ev-map" />
    </div>
  );
}
