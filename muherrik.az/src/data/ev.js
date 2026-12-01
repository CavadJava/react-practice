// Təxmini WLTP-yə yaxın real yürüş (km) — kobud cədvəl, model + batareya tutumuna görə.
// Dəqiq rəqəm il, versiya, təkər ölçüsü, hava və sürmə tərzindən asılıdır.
const KM_PER_KWH = { 'Model 3': 6.3, 'Model Y': 5.8, 'Model S': 5.6, 'Model X': 4.9 };

export function estimateRange(model, kwh) {
  if (!kwh) return null;
  const key = Object.keys(KM_PER_KWH).find((k) => (model || '').toLowerCase().includes(k.toLowerCase()));
  const eff = KM_PER_KWH[key] || 5.5;
  const mid = kwh * eff;
  return { min: Math.round((mid * 0.85) / 10) * 10, max: Math.round(mid / 10) * 10 };
}

export const ORIGIN_TIP =
  'Yığıldığı bazar vacibdir: ABŞ, Çin, Koreya və Avropa versiyaları fərqli spesifikasiyaya (batareya, fənərlər, menyu dili), ' +
  'zəmanət şərtlərinə (bəzi bazarların zəmanəti Azərbaycanda keçərli olmaya bilər) və şarj portuna (NACS/CCS1, GB/T, CCS2) malik ola bilər — ' +
  'adapter ehtiyacını yoxlayın.';

// turbo.az-ın "Hansı bazar üçün yığılıb" siyahısı (q[market] seçimləri, 2026-11-27 yoxlanılıb)
export const ORIGINS = ['Amerika', 'Avropa', 'Çin', 'Dubay', 'Koreya', 'Rəsmi diler', 'Rusiya', 'Yaponiya', 'Digər'];
