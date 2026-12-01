import { useEffect, useRef, useState } from 'react';
import { addFocusSeconds, addPomodoro } from '../focusLog.js';

// Pomodoro: 25 dəq iş → 5 dəq fasilə, 4 iş dövründən sonra 15 dəq uzun fasilə.
const MODES = {
  focus: { label: 'Fokus', minutes: 25 },
  short: { label: 'Qısa fasilə', minutes: 5 },
  long: { label: 'Uzun fasilə', minutes: 15 },
};
const CYCLES_BEFORE_LONG = 4;
const KEY = 'tedris-focus';

const DEFAULT_DUR = { focus: 25, short: 5, long: 15 };

// İş (fokus) mərhələsinin rəngi
const COLORS = {
  blue: { label: 'Mavi', hex: '#3b82f6' },
  rose: { label: 'Qırmızı', hex: '#e11d48' },
  amber: { label: 'Narıncı', hex: '#d97706' },
  teal: { label: 'Yaşıl-mavi', hex: '#0d9488' },
  indigo: { label: 'Göy', hex: '#4f46e5' },
  slate: { label: 'Boz', hex: '#475569' },
};
const BASE_W = 300;
const MIN_DUR = 1;
const MAX_DUR = 120;

// İstifadəçinin verdiyi müddətləri təmizləyir (yanlış dəyər → standart)
function cleanDur(d, legacyFocus) {
  const out = { ...DEFAULT_DUR };
  if (d && typeof d === 'object') {
    for (const k of Object.keys(DEFAULT_DUR)) {
      const v = Number(d[k]);
      if (Number.isInteger(v) && v >= MIN_DUR && v <= MAX_DUR) out[k] = v;
    }
  } else if (Number.isInteger(legacyFocus) && legacyFocus >= MIN_DUR && legacyFocus <= MAX_DUR) {
    out.focus = legacyFocus;
  }
  return out;
}

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      open: p.open !== false,
      color: COLORS[p.color] ? p.color : 'blue',
      scale: Number.isFinite(p.scale) && p.scale >= 0.6 && p.scale <= 2 ? p.scale : 1,
      sound: p.sound !== false,
      dur: cleanDur(p.dur, p.focusMin),
    };
  } catch {
    return { open: true, sound: true, dur: { ...DEFAULT_DUR }, color: 'blue', scale: 1 };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* localStorage yoxdursa, yadda saxlanmır */
  }
}

// Öz səsi (qısa yazı, dataURL). localStorage limiti ~5MB, ona görə 8 saniyə ilə məhdudlaşır.
const VOICE_KEY = KEY + '-voice';
const MAX_REC_MS = 8000;

function loadVoice() {
  try {
    return localStorage.getItem(VOICE_KEY);
  } catch {
    return null;
  }
}

function saveVoice(dataUrl) {
  try {
    localStorage.setItem(VOICE_KEY, dataUrl);
    return true;
  } catch {
    return false; // yer yoxdur və ya yazma bloklanıb
  }
}

function removeVoice() {
  try {
    localStorage.removeItem(VOICE_KEY);
  } catch {
    /* ignore */
  }
}

function loadPos() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY + '-pos') || 'null');
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  } catch {
    return null;
  }
}

// Səs: xarici fayl yoxdur, Web Audio ilə bip. Brauzer səsə yalnız istifadəçi kliki
// ilə icazə verir, ona görə ilk "Başla" kliki AudioContext-i aktivləşdirir.
let audioCtx = null;

function ensureAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function beep(count = 3) {
  const ctx = ensureAudio();
  if (!ctx) return;
  for (let i = 0; i < count; i++) {
    const t = i * 0.45;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + t);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + t);
    osc.stop(ctx.currentTime + t + 0.32);
  }
}

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function durationOf(mode, dur) {
  return dur[mode] * 60;
}

export default function FocusTimer() {
  const init = useRef(loadPrefs()).current;
  const [open, setOpen] = useState(init.open);
  const [sound, setSound] = useState(init.sound);
  const [color, setColor] = useState(init.color);
  const [scale, setScale] = useState(init.scale);
  const rzRef = useRef(null);
  const [dur, setDur] = useState(init.dur);

  const [mode, setMode] = useState('focus');
  const [cycle, setCycle] = useState(1); // cari iş dövrü (1..4)
  const [left, setLeft] = useState(init.dur.focus * 60);
  const [running, setRunning] = useState(false);
  const [pos, setPos] = useState(() => loadPos());
  const [voice, setVoice] = useState(() => loadVoice());
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState('');
  const recRef = useRef(null);
  const recTimer = useRef(null);

  const cardRef = useRef(null);
  const pillRef = useRef(null);
  const drag = useRef(null);
  const pillStart = useRef(null);
  const pillMoved = useRef(false);
  const soundRef = useRef(sound);

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  useEffect(() => {
    savePrefs({ open, sound, dur, color, scale });
  }, [open, sound, dur, color, scale]);

  // Hər saniyə bir azalır
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const pendingSec = useRef(0);

  function flushLog() {
    if (pendingSec.current > 0) {
      addFocusSeconds(pendingSec.current);
      pendingSec.current = 0;
    }
  }

  // Hər saniyə bir azalır; fokus mərhələsində saniyələr jurnala yazılır (10 saniyədən bir yazılır)
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      setLeft((s) => (s > 0 ? s - 1 : 0));
      if (modeRef.current === 'focus') {
        pendingSec.current += 1;
        if (pendingSec.current >= 10) flushLog();
      }
    }, 1000);
    return () => {
      clearInterval(id);
      flushLog();
    };
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  // Səhifədən çıxanda qalan saniyələri yaz
  useEffect(() => () => flushLog(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Vaxt bitəndə: dayan, səs çal, növbəti mərhələni hazırla (avtomatik başlamır)
  useEffect(() => {
    if (running && left === 0) {
      setRunning(false);
      flushLog();
      if (mode === 'focus') addPomodoro();
      const finished = MODES[mode].label;
      const nextLabel = mode === 'focus'
        ? (cycle >= CYCLES_BEFORE_LONG ? MODES.long.label : MODES.short.label)
        : MODES.focus.label;
      if (soundRef.current) playEnd();
      setNotice(`${finished} bitdi. İndi: ${nextLabel}. Başlamaq üçün "Başla" basın.`);
      notify(`${finished} bitdi`, `İndi: ${nextLabel}`);
      advance();
    }
  }, [left, running]); // eslint-disable-line react-hooks/exhaustive-deps

  function playEnd() {
    if (voice) {
      try {
        const a = new Audio(voice);
        a.play().catch(() => beep(3));
        return;
      } catch {
        /* aşağıdakı bip */
      }
    }
    beep(3);
  }

  function notify(title, body) {
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
    } catch {
      /* brauzer dəstəkləmir */
    }
  }

  async function askNotify() {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch {
      /* ignore */
    }
  }

  async function startRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        setNotice('Bu brauzer səs yazmağı dəstəkləmir.');
        return;
      }
      await askNotify();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const rec = new MediaRecorder(stream);
      recRef.current = rec;
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const url = String(reader.result);
          if (saveVoice(url)) {
            setVoice(url);
            setNotice('Səs yadda saxlandı. Vaxt bitəndə bu səs çalınacaq.');
          } else {
            setNotice('Səs çox böyükdür və ya yer yoxdur. Daha qısa yazın.');
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      setRecording(true);
      clearTimeout(recTimer.current);
      recTimer.current = setTimeout(stopRecording, MAX_REC_MS);
    } catch {
      setNotice('Mikrofona icazə verilmədi.');
    }
  }

  function stopRecording() {
    clearTimeout(recTimer.current);
    const rec = recRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
    recRef.current = null;
    setRecording(false);
  }

  function testVoice() {
    if (!voice) return;
    try {
      new Audio(voice).play().catch(() => setNotice('Səs çalına bilmədi.'));
    } catch {
      setNotice('Səs çalına bilmədi.');
    }
  }

  function deleteVoice() {
    removeVoice();
    setVoice(null);
    setNotice('Öz səsi silindi. Standart bip çalınacaq.');
  }

  // Mərhələ bitəndə növbəti mərhələni təyin edir
  function advance() {
    if (mode === 'focus') {
      const nextMode = cycle >= CYCLES_BEFORE_LONG ? 'long' : 'short';
      setMode(nextMode);
      setLeft(durationOf(nextMode, dur));
    } else {
      // fasilə bitdi → yeni iş dövrü
      const nextCycle = mode === 'long' ? 1 : cycle + 1;
      setCycle(nextCycle);
      setMode('focus');
      setLeft(durationOf('focus', dur));
    }
  }

  function toggleRun() {
    ensureAudio();
    setRunning((r) => !r);
  }

  function resetCurrent() {
    setRunning(false);
    setLeft(durationOf(mode, dur));
  }

  function skip() {
    setRunning(false);
    advance();
  }

  function resetAll() {
    setRunning(false);
    setMode('focus');
    setCycle(1);
    setLeft(durationOf('focus', dur));
  }

  // Müddəti əl ilə dəyişmək (yalnız dayanıbsa). Cari mərhələ həmin tipdədirsə, vaxt da yenilənir.
  function changeDur(kind, raw) {
    const v = Math.round(Number(raw));
    if (!Number.isInteger(v) || v < MIN_DUR || v > MAX_DUR) return;
    setDur((d) => ({ ...d, [kind]: v }));
    if (!running && mode === kind) setLeft(v * 60);
  }

  // ---- Sürükləmə: kart (başlıqdan) ----
  function onDragStart(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    el.setPointerCapture?.(e.pointerId);
  }

  function onDragMove(e) {
    if (!drag.current || !cardRef.current) return;
    const w = cardRef.current.getBoundingClientRect().width;
    const h = cardRef.current.getBoundingClientRect().height;
    const x = Math.min(Math.max(0, e.clientX - drag.current.dx), window.innerWidth - w);
    const y = Math.min(Math.max(0, e.clientY - drag.current.dy), window.innerHeight - h);
    setPos({ x, y });
  }

  function onDragEnd() {
    if (!drag.current) return;
    drag.current = null;
    if (pos) {
      try {
        localStorage.setItem(KEY + '-pos', JSON.stringify(pos));
      } catch {
        /* ignore */
      }
    }
  }

  // ---- Sürükləmə: gizli düymə (pill) ----
  function onPillDown(e) {
    e.preventDefault();
    const r = pillRef.current.getBoundingClientRect();
    pillStart.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY };
    pillMoved.current = false;
    pillRef.current.setPointerCapture?.(e.pointerId);
  }

  function onPillMove(e) {
    if (!pillStart.current || !pillRef.current) return;
    const st = pillStart.current;
    if (!pillMoved.current && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) < 5) return;
    pillMoved.current = true;
    const w = pillRef.current.getBoundingClientRect().width;
    const h = pillRef.current.getBoundingClientRect().height;
    const x = Math.min(Math.max(0, e.clientX - st.dx), window.innerWidth - w);
    const y = Math.min(Math.max(0, e.clientY - st.dy), window.innerHeight - h);
    setPos({ x, y });
  }

  function onPillUp() {
    pillStart.current = null;
    setTimeout(() => {
      pillMoved.current = false;
    }, 0);
    if (pos) {
      try {
        localStorage.setItem(KEY + '-pos', JSON.stringify(pos));
      } catch {
        /* ignore */
      }
    }
  }

  // ---- Ölçü: künclərdən tutub böyüt/kiçilt (əks künc yerində qalır) ----
  // Tutacağı tutanda əks künc "lövbər" olur, kursor həmin künclə kartın ölçüsünü müəyyən edir.
  function onResizeDown(corner, e) {
    e.preventDefault();
    e.stopPropagation();
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!pos) setPos({ x: r.left, y: r.top });
    const right = corner.includes('e');
    const bottom = corner.includes('s');
    rzRef.current = {
      right,
      bottom,
      anchorX: right ? r.left : r.right,
      anchorY: bottom ? r.top : r.bottom,
      baseW: el.offsetWidth, // transform-dan təsirlənməyən layout ölçüsü
      baseH: el.offsetHeight,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onResizeMove(e) {
    const st = rzRef.current;
    if (!st) return;
    const wNew = st.right ? e.clientX - st.anchorX : st.anchorX - e.clientX;
    const hNew = st.bottom ? e.clientY - st.anchorY : st.anchorY - e.clientY;
    const sW = wNew / st.baseW;
    const sH = hNew / st.baseH;
    const next = Math.min(2, Math.max(0.6, (sW + sH) / 2));
    const w = st.baseW * next;
    const h = st.baseH * next;
    let x = st.right ? st.anchorX : st.anchorX - w;
    let y = st.bottom ? st.anchorY : st.anchorY - h;
    x = Math.min(Math.max(0, x), window.innerWidth - w);
    y = Math.min(Math.max(0, y), window.innerHeight - h);
    setScale(next);
    setPos({ x, y });
  }

  function onResizeEnd() {
    rzRef.current = null;
  }

  // Pəncərə kiçiləndə timer ekrandan çıxmasın
  useEffect(() => {
    const fit = () => {
      setPos((p) => {
        if (!p) return p;
        const el = cardRef.current || pillRef.current;
        const w = el ? el.getBoundingClientRect().width : 0;
        const h = el ? el.getBoundingClientRect().height : 0;
        const x = Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w));
        const y = Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - h));
        return x === p.x && y === p.y ? p : { x, y };
      });
    };
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const posStyle = pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined;
  // Ölçü transform: scale ilə (zoom yox — zoom koordinatları qarışdırıb sıçrayışa səbəb olurdu)
  const scaleStyle = pos
    ? { transform: `scale(${scale})`, transformOrigin: 'top left' }
    : { transform: `translateY(-50%) scale(${scale})`, transformOrigin: 'right center' };
  const colorStyle = { '--focus-base': COLORS[color].hex };
  const total = durationOf(mode, dur);
  const pct = Math.round(((total - left) / total) * 100);
  const modeLabel = MODES[mode].label;
  const title = `${modeLabel} · ${cycle}/${CYCLES_BEFORE_LONG}`;

  if (!open) {
    return (
      <button
        type="button"
        ref={pillRef}
        style={{ ...posStyle, ...scaleStyle, ...colorStyle }}
        className={`focus-pill ${running ? 'is-running' : ''} mode-${mode}`}
        onPointerDown={onPillDown}
        onPointerMove={onPillMove}
        onPointerUp={onPillUp}
        onPointerCancel={onPillUp}
        onClick={(e) => {
          if (pillMoved.current) {
            e.preventDefault();
            return;
          }
          setOpen(true);
        }}
        aria-label="Pomodoro taymerini aç (sürükləyə bilərsiniz)"
      >
        {fmt(left)}
      </button>
    );
  }

  return (
    <aside
      ref={cardRef}
      style={{ ...posStyle, ...scaleStyle, ...colorStyle }}
      className={`focus-card mode-${mode}`}
      onPointerMove={(e) => { onDragMove(e); onResizeMove(e); }}
      onPointerUp={(e) => { onDragEnd(e); onResizeEnd(e); }}
      onPointerCancel={(e) => { onDragEnd(e); onResizeEnd(e); }}
      aria-label="Pomodoro taymeri"
    >
      {['nw', 'ne', 'sw', 'se'].map((c) => (
        <span
          key={c}
          className={`focus-rz focus-rz-${c}`}
          onPointerDown={(e) => onResizeDown(c, e)}
          title="Ölçünü dəyişmək üçün sürüklə"
          aria-hidden="true"
        />
      ))}
      <div className="focus-head" onPointerDown={onDragStart} title="Sürükləyib yerini dəyişin">
        <span className="focus-grip" aria-hidden="true">
          ⠿ Pomodoro
        </span>
        <button type="button" className="focus-hide" onClick={() => setOpen(false)}>
          Gizlət
        </button>
      </div>

      <div className="focus-mode">
        <strong>{modeLabel}</strong>
        <span>{title}</span>
      </div>

      {notice && (
        <p className="focus-notice" role="status" aria-live="polite">
          {notice}
        </p>
      )}

      <div className="focus-time" role="timer" aria-live="off">
        {fmt(left)}
      </div>
      <div className="focus-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>

      <div className="focus-cycles" aria-label="İş dövrləri">
        {Array.from({ length: CYCLES_BEFORE_LONG }, (_, i) => (
          <i key={i} className={i < cycle - (mode === 'focus' ? 1 : 0) ? 'done' : ''} />
        ))}
      </div>

      <div className="focus-actions">
        <button type="button" className="focus-primary" onClick={toggleRun}>
          {running ? 'Dayandır' : left === total ? 'Başla' : 'Davam et'}
        </button>
        <button type="button" onClick={resetCurrent}>Sıfırla</button>
        <button type="button" onClick={skip}>Keç</button>
      </div>

      <div className="focus-durs" aria-label="Müddətləri özünüz təyin edin">
        {[
          ['focus', 'İş'],
          ['short', 'Qısa'],
          ['long', 'Uzun'],
        ].map(([k, label]) => (
          <label key={k} className={k === mode ? 'is-active' : ''}>
            <span>{label}</span>
            <input
              type="number"
              min={MIN_DUR}
              max={MAX_DUR}
              step={1}
              value={dur[k]}
              disabled={running}
              onChange={(e) => changeDur(k, e.target.value)}
              aria-label={`${label} müddəti, dəqiqə`}
            />
            <small>dəq</small>
          </label>
        ))}
      </div>

      <div className="focus-colors" aria-label="Rəng">
        {Object.entries(COLORS).map(([k, c]) => (
          <button
            key={k}
            type="button"
            className={k === color ? 'is-active' : ''}
            style={{ background: c.hex }}
            onClick={() => setColor(k)}
            aria-label={`Rəng: ${c.label}`}
            aria-pressed={k === color}
            title={c.label}
          />
        ))}
      </div>

      <div className="focus-foot">
        <button type="button" className="focus-sound" onClick={() => setSound((v) => !v)} aria-pressed={sound}>
          {sound ? '🔔 Səs' : '🔕 Səssiz'}
        </button>
        <button type="button" onClick={resetAll}>Yeni dövrə</button>
      </div>

      <div className="focus-voice">
        {recording ? (
          <button type="button" className="focus-rec is-rec" onClick={stopRecording}>
            ⏹ Dayandır (maks 8 san)
          </button>
        ) : (
          <button type="button" onClick={startRecording}>🎙 Səs yaz</button>
        )}
        <button type="button" onClick={testVoice} disabled={!voice}>▶ Dinlə</button>
        <button type="button" onClick={deleteVoice} disabled={!voice}>Sil</button>
      </div>
    </aside>
  );
}
