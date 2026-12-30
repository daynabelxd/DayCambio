'use strict';

const DC_STORAGE = Object.freeze({
  theme: 'daycambio_theme_mode',
  accent: 'daycambio_neon',
  customRate: 'daycambio_custom_rate',
  mobileMode: 'daycambio_mobile_fee_mode'
});

const DC_MIN_MOBILE_FEE = 14.0;
const DC_BANK_FEE_RATE = 0.01;
const DC_API_ENDPOINT = 'https://ve.dolarapi.com/v1/dolares';

const DC_ALLOWED_ACCENTS = Object.freeze([
  '#14d8e8',
  '#c084fc',
  '#f472b6',
  '#60a5fa',
  '#00f5d4',
  '#a855f7',
  '#ec4899',
  '#38bdf8'
]);

const DC_CURRENCY_SYMBOLS = Object.freeze({
  EUR: '€',
  BRL: 'R$',
  COP: 'COL$',
  ARS: 'ARS$',
  CUSTOM: '★',
  USD: '$',
  USDT: '₮',
  VES: 'Bs.'
});

const DC_MOBILE_FEE_PROFILES = Object.freeze({
  P2P: Object.freeze({
    key: 'P2P',
    rate: 0.003,
    min: DC_MIN_MOBILE_FEE,
    payer: 'Quien envía',
    label: 'Pago Móvil P2P (0,30%, mín. Bs. 14)'
  }),
  P2C: Object.freeze({
    key: 'P2C',
    rate: 0.015,
    min: DC_MIN_MOBILE_FEE,
    payer: 'El comercio',
    label: 'Pago Móvil P2C (hasta 1,50%, mín. Bs. 14)'
  }),
  C2P_INTER: Object.freeze({
    key: 'C2P_INTER',
    rate: 0.02,
    min: DC_MIN_MOBILE_FEE,
    payer: 'El comercio',
    label: 'C2P interbancario (hasta 2%, mín. Bs. 14)'
  }),
  C2P_SAME: Object.freeze({
    key: 'C2P_SAME',
    rate: 0.0175,
    min: DC_MIN_MOBILE_FEE,
    payer: 'El comercio',
    label: 'C2P mismo banco (1,75%, mín. Bs. 14)'
  }),
  TRANSFER_SAME: Object.freeze({
    key: 'TRANSFER_SAME',
    rate: 0,
    min: 0,
    payer: '—',
    label: 'Transferencia mismo banco (sin comisión / mínima)'
  })
});

const DC_TARIFF_SUMMARY = Object.freeze([
  {
    channel: 'Pago Móvil P2P (persona a persona)',
    fee: '0,30%, mín. Bs. 14',
    payer: 'Quien envía',
    note: 'En montos bajos el piso de Bs. 14 pesa más que el 0,30%.'
  },
  {
    channel: 'Pago Móvil P2C (a comercio)',
    fee: 'Hasta 1,50%, mín. Bs. 14',
    payer: 'El comercio',
    note: 'Suele trasladarse al precio final.'
  },
  {
    channel: 'Pago Móvil C2P',
    fee: 'Hasta 2% interbancario / 1,75% mismo banco',
    payer: 'El comercio',
    note: 'Mínimo Bs. 14; de las modalidades más costosas.'
  },
  {
    channel: 'Tarjeta de débito (POS)',
    fee: '1,5% a 2%',
    payer: 'El comercio',
    note: 'Rango similar al Pago Móvil P2C.'
  },
  {
    channel: 'Tarjeta de crédito (POS)',
    fee: '3% a 5%',
    payer: 'El comercio',
    note: 'Tope mensual POS banco: Bs. 23.771 (referencial).'
  },
  {
    channel: 'Biopago / botón de pago',
    fee: 'Variable según rubro',
    payer: 'El comercio',
    note: 'Sujeto a topes del BCV para puntos de venta.'
  },
  {
    channel: 'Transferencia interbancaria',
    fee: '0,30% a 2%, mín. Bs. 14',
    payer: 'Según modalidad',
    note: 'Comparte riel P2P/C2P en banca en línea.'
  },
  {
    channel: 'Transferencia mismo banco',
    fee: 'Sin comisión o mínima',
    payer: '—',
    note: 'Suele ser la opción más económica.'
  }
]);

let dcToastTimer = null;
let dcLastNotifiedRate = null;
let dcFetchInFlight = null;
let dcLastFocusedElement = null;

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignorar fallos de cuota o modo privado restringido
  }
}

function loadCustomRate() {
  const raw = String(safeStorageGet(DC_STORAGE.customRate) || '').replace(',', '.');
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 900.0;
}

function loadMobileFeeMode() {
  const saved = String(safeStorageGet(DC_STORAGE.mobileMode) || 'P2P').toUpperCase();
  return Object.prototype.hasOwnProperty.call(DC_MOBILE_FEE_PROFILES, saved) ? saved : 'P2P';
}

const initialCustomRate = loadCustomRate();

const DC_STATE = {
  currency: 'USD',
  isVesToForeign: false,
  rateMode: 'today', // 'today' | 'tomorrow'
  mobileFeeMode: loadMobileFeeMode(),
  customRate: initialCustomRate,
  rates: {
    USD: 880.12,
    EUR: 985.73,
    USDT: 1002.65,
    BRL: 158.42,
    COP: 0.21,
    ARS: 0.73,
    CUSTOM: initialCustomRate,
    VES: 1.0
  },
  ratesTomorrow: {
    USD: 885.0,
    EUR: 990.0,
    isEstimated: true
  },
  lastUpdatedLabel: 'Actualizado · Hoy'
};

function normalizeCurrency(code) {
  if (!code) return 'USD';
  const upper = String(code).trim().toUpperCase();
  if (upper === 'MYRATE') return 'CUSTOM';
  return Object.prototype.hasOwnProperty.call(DC_CURRENCY_SYMBOLS, upper) ? upper : 'USD';
}

function parseDecimal(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : 0;
  }

  let cleaned = String(value || '').trim().replace(/\s+/g, '');
  if (!cleaned) return 0;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    cleaned =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  } else if ((cleaned.match(/\./g) || []).length > 1) {
    cleaned = cleaned.replace(/\./g, '');
  }

  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function formatNumber(value, decimals = 2) {
  return (Number.isFinite(value) ? value : 0).toLocaleString('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatBs(value) {
  return `Bs. ${formatNumber(value, 2)}`;
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  container.replaceChildren();
  const toast = document.createElement('div');
  toast.className = 'dc-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.textContent = String(message || '');
  container.appendChild(toast);

  clearTimeout(dcToastTimer);
  dcToastTimer = setTimeout(() => {
    toast.remove();
  }, 2600);
}

function hexToRgba(hex, alpha = 0.25) {
  const clean = String(hex || '#14d8e8').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const intVal = Number.parseInt(full, 16);
  if (Number.isNaN(intVal) || full.length !== 6) {
    return `rgba(20, 216, 232, ${alpha})`;
  }

  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function setAccentTheme(hex) {
  const lower = String(hex || '').trim().toLowerCase();
  const safeHex = DC_ALLOWED_ACCENTS.includes(lower) ? lower : '#14d8e8';

  document.documentElement.style.setProperty('--dc-accent', safeHex);
  document.documentElement.style.setProperty('--dc-accent-glow', hexToRgba(safeHex, 0.28));
  safeStorageSet(DC_STORAGE.accent, safeHex);

  document.querySelectorAll('.dc-dot').forEach((dot) => {
    const dotColor = (dot.dataset?.color || '').trim().toLowerCase();
    dot.classList.toggle('is-active', dotColor === safeHex);
  });
}

function applyThemeMode(isLight) {
  const light = Boolean(isLight);
  document.body?.classList.toggle('light', light);
  document.documentElement.classList.toggle('light', light);
  document.documentElement.classList.toggle('dark', !light);
  safeStorageSet(DC_STORAGE.theme, light ? 'light' : 'dark');
}

function toggleDarkMode() {
  const nextIsLight = !document.documentElement.classList.contains('light');
  applyThemeMode(nextIsLight);
}

function loadSavedTheme() {
  const savedMode = safeStorageGet(DC_STORAGE.theme);
  const isLight = savedMode === 'light' || savedMode === 'true';
  applyThemeMode(isLight);

  const savedAccent = safeStorageGet(DC_STORAGE.accent) || '#14d8e8';
  setAccentTheme(savedAccent);

  const selector = document.getElementById('mobile-fee-mode');
  if (selector) selector.value = DC_STATE.mobileFeeMode;
}

function getActiveRate(currency = DC_STATE.currency) {
  const code = normalizeCurrency(currency);
  if (code === 'VES') return 1.0;
  if (code === 'CUSTOM') return DC_STATE.customRate;

  if (DC_STATE.rateMode === 'tomorrow') {
    if (code === 'USD') return DC_STATE.ratesTomorrow.USD;
    if (code === 'EUR') return DC_STATE.ratesTomorrow.EUR;
  }

  return DC_STATE.rates[code] || DC_STATE.rates.USD;
}

function getCurrencySymbol(currency) {
  return DC_CURRENCY_SYMBOLS[normalizeCurrency(currency)] || '$';
}

function selectTab(currency) {
  DC_STATE.currency = normalizeCurrency(currency);
  document.querySelectorAll('.dc-tab').forEach((btn) => {
    const isSelected = btn.id === `tab-${DC_STATE.currency}`;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  });
  updateInputSymbol();
  calculateConversion();
}

function updateInputSymbol() {
  const symElem = document.getElementById('input-symbol');
  const labelElem = document.getElementById('input-label-text');
  const dirElem = document.getElementById('direction-indicator');

  if (DC_STATE.isVesToForeign) {
    if (symElem) symElem.textContent = 'Bs.';
    if (labelElem) labelElem.textContent = 'Monto en Bolívares';
    if (dirElem) dirElem.textContent = `Bs. -> ${DC_STATE.currency}`;
    return;
  }

  if (symElem) symElem.textContent = getCurrencySymbol(DC_STATE.currency);
  if (labelElem) labelElem.textContent = `Monto en ${DC_STATE.currency}`;
  if (dirElem) dirElem.textContent = `${DC_STATE.currency} -> Bs.`;
}

function invertDirection() {
  DC_STATE.isVesToForeign = !DC_STATE.isVesToForeign;
  updateInputSymbol();
  calculateConversion();
}

function clearCalculator() {
  const input = document.getElementById('main-amount');
  if (input) input.value = '';
  calculateConversion();
}

function setMobileFeeMode(mode) {
  const upper = String(mode || 'P2P').toUpperCase();
  DC_STATE.mobileFeeMode = Object.prototype.hasOwnProperty.call(DC_MOBILE_FEE_PROFILES, upper)
    ? upper
    : 'P2P';
  safeStorageSet(DC_STORAGE.mobileMode, DC_STATE.mobileFeeMode);

  const selector = document.getElementById('mobile-fee-mode');
  if (selector && selector.value !== DC_STATE.mobileFeeMode) {
    selector.value = DC_STATE.mobileFeeMode;
  }
  calculateConversion();
}

function calculateMobileFeeBreakdown(baseBs, mode = DC_STATE.mobileFeeMode, hasAmount = true) {
  const profile = DC_MOBILE_FEE_PROFILES[mode] || DC_MOBILE_FEE_PROFILES.P2P;

  if (!hasAmount || baseBs <= 0) {
    return { profile, fee: 0, minApplied: false, effectivePct: 0 };
  }

  if (profile.rate === 0 && profile.min === 0) {
    return { profile, fee: 0, minApplied: false, effectivePct: 0 };
  }

  const pctFee = baseBs * profile.rate;
  const fee = Math.max(pctFee, profile.min);
  const minApplied = profile.min > 0 && pctFee < profile.min;
  const effectivePct = (fee / baseBs) * 100;

  return { profile, fee, minApplied, effectivePct };
}

function updateRateModeUI() {
  const isTomorrow = DC_STATE.rateMode === 'tomorrow';
  const btnProxima = document.getElementById('btn-toggle-proxima');
  const lblManana = document.getElementById('lbl-tasa-manana');

  if (btnProxima) {
    btnProxima.textContent = isTomorrow
      ? 'Usando: Tasa Mañana (Est.)'
      : 'Usando: Tasa Vigente (Hoy)';
  }
  if (lblManana) {
    lblManana.textContent = isTomorrow ? 'Usar Hoy' : 'Tasa Mañana';
  }
}

function toggleTasaProxima() {
  DC_STATE.rateMode = DC_STATE.rateMode === 'tomorrow' ? 'today' : 'tomorrow';
  updateRateModeUI();
  actualizarVistaTasas();
}

function toggleTomorrowRate() {
  toggleTasaProxima();
}

async function fetchLatestRates(showFeedback = false) {
  if (dcFetchInFlight) return dcFetchInFlight;

  const icon = document.getElementById('refresh-icon');
  if (icon) icon.classList.add('animate-spin');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  dcFetchInFlight = (async () => {
    try {
      const res = await fetch(DC_API_ENDPOINT, {
        cache: 'no-store',
        signal: controller.signal
      });
      if (!res.ok) {
        if (showFeedback) showToast('No se pudo actualizar; usando respaldo');
        return;
      }

      const data = await res.json();
      if (!Array.isArray(data)) {
        if (showFeedback) showToast('Respuesta inválida; usando respaldo');
        return;
      }

      const bcv = data.find((d) => d?.fuente === 'oficial' || d?.key === 'oficial');
      const paralelo = data.find(
        (d) =>
          d?.fuente === 'paralelo' ||
          d?.key === 'enparalelovzla' ||
          d?.titulo?.toLowerCase().includes('paralelo')
      );

      if (bcv && Number.isFinite(Number(bcv.promedio)) && Number(bcv.promedio) > 0) {
        const oldRate = DC_STATE.rates.USD;
        const usdRate = Number(bcv.promedio);

        DC_STATE.rates.USD = usdRate;
        DC_STATE.rates.EUR = Number((usdRate * 1.12).toFixed(2));
        DC_STATE.rates.BRL = Number((usdRate * 0.18).toFixed(2));
        DC_STATE.rates.COP = Number((usdRate / 4150).toFixed(4));
        DC_STATE.rates.ARS = Number((usdRate / 1200).toFixed(4));

        const dayOfWeek = new Date().getDay();
        const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0;
        DC_STATE.ratesTomorrow.USD = isWeekend ? usdRate : Number((usdRate * 1.005).toFixed(2));
        DC_STATE.ratesTomorrow.EUR = isWeekend
          ? DC_STATE.rates.EUR
          : Number((DC_STATE.rates.EUR * 1.005).toFixed(2));

        checkAndNotifyRateChange(oldRate, usdRate);
      }

      if (paralelo && Number.isFinite(Number(paralelo.promedio)) && Number(paralelo.promedio) > 0) {
        DC_STATE.rates.USDT = Number(paralelo.promedio);
      }

      if (showFeedback) showToast('Tasas actualizadas');
    } catch {
      if (showFeedback) showToast('Sin conexión o tiempo agotado; usando tasas locales');
    } finally {
      clearTimeout(timeoutId);
      if (icon) icon.classList.remove('animate-spin');
      dcFetchInFlight = null;
      actualizarVistaTasas();
    }
  })();

  return dcFetchInFlight;
}

function actualizarVistaTasas() {
  setTextById('rate-usd', formatNumber(getActiveRate('USD'), 2));
  setTextById('rate-eur', formatNumber(getActiveRate('EUR'), 2));
  setTextById('rate-usdt', formatNumber(DC_STATE.rates.USDT, 2));

  const today = new Date().toLocaleDateString('es-VE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const modeLabel = DC_STATE.rateMode === 'tomorrow' ? 'Tasa Mañana (Est.)' : 'Tasa Hoy';
  DC_STATE.lastUpdatedLabel = `Actualizado · ${today} (${modeLabel})`;

  setTextById('update-date-label', DC_STATE.lastUpdatedLabel);
  updateRateModeUI();
  calculateConversion();
}

function checkAndNotifyRateChange(oldRate, newRate) {
  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    Number.isFinite(oldRate) &&
    oldRate > 0 &&
    Math.abs(oldRate - newRate) >= 0.01 &&
    dcLastNotifiedRate !== newRate
  ) {
    dcLastNotifiedRate = newRate;
    new Notification('DayCambio: Cambio de Tasa BCV', {
      body: `La tasa oficial del BCV se ha actualizado a: Bs. ${formatNumber(newRate, 2)}`,
      icon: 'icon-192.png'
    });
  }
}

function calculateConversion() {
  const input = document.getElementById('main-amount');
  const rawText = String(input?.value || '').trim();
  const hasAmount = rawText.length > 0;
  const amount = parseDecimal(rawText);
  const currentRate = getActiveRate(DC_STATE.currency);
  const decimals = DC_STATE.currency === 'COP' || DC_STATE.currency === 'ARS' ? 4 : 2;

  setTextById(
    'rate-reference-label',
    `1 ${DC_STATE.currency} = ${formatNumber(currentRate, decimals)} Bs.`
  );

  if (DC_STATE.isVesToForeign) {
    const convertedForeign = currentRate > 0 ? amount / currentRate : 0;
    setTextById('result-symbol', getCurrencySymbol(DC_STATE.currency));
    setTextById('main-result', formatNumber(convertedForeign, 2));
    setTextById('fee-bank', 'No aplica');
    setTextById('fee-mobile', 'No aplica');
    setTextById('fee-mobile-note', 'Aplica solo en operaciones en Bs.');
    setTextById(
      'total-with-fees',
      `${getCurrencySymbol(DC_STATE.currency)} ${formatNumber(convertedForeign, 2)}`
    );
    return;
  }

  const baseBs = amount * currentRate;
  const bankFee = baseBs * DC_BANK_FEE_RATE;
  const mobile = calculateMobileFeeBreakdown(baseBs, DC_STATE.mobileFeeMode, hasAmount);
  const totalWithMobile = baseBs + mobile.fee;

  setTextById('result-symbol', 'Bs.');
  setTextById('main-result', formatNumber(baseBs, 2));
  setTextById('fee-bank', formatBs(bankFee));
  setTextById('fee-mobile', formatBs(mobile.fee));

  let noteText = `Paga: ${mobile.profile.payer}`;
  if (hasAmount && baseBs > 0) {
    noteText += mobile.minApplied
      ? ` · Mín. Bs. 14 aplicado (efec. ${formatNumber(mobile.effectivePct, 1)}%)`
      : ` · ${(mobile.profile.rate * 100).toFixed(2).replace('.', ',')}%`;
  }
  setTextById('fee-mobile-note', noteText);
  setTextById('total-with-fees', formatBs(totalWithMobile));
}

async function copyResult() {
  const sym = document.getElementById('result-symbol')?.textContent || 'Bs.';
  const val = document.getElementById('main-result')?.textContent || '0,00';
  const text = `${sym} ${val}`;

  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    } finally {
      document.body.removeChild(ta);
    }
  }

  showToast(ok ? 'Resultado copiado' : text);
}

function openModal(id) {
  if (!id) return;
  if (id === 'modal-chart') populateHistoryModal();
  if (id === 'modal-regional') populateRegionalModal();
  if (id === 'modal-tarifario') renderMobileTariffModal();

  const modal = document.getElementById(id);
  if (!modal) return;
  dcLastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.classList.add('is-open');
}

function closeModal(id) {
  if (!id) return;
  document.getElementById(id)?.classList.remove('is-open');
  if (dcLastFocusedElement && document.contains(dcLastFocusedElement)) {
    dcLastFocusedElement.focus();
  }
  dcLastFocusedElement = null;
}

function renderMobileTariffModal() {
  const container = document.getElementById('tariff-table-body');
  if (!container) return;

  const fragment = document.createDocumentFragment();
  DC_TARIFF_SUMMARY.forEach((row) => {
    const item = document.createElement('div');
    item.className = 'dc-tariff-row';

    const title = document.createElement('div');
    title.className = 'font-semibold';
    title.textContent = row.channel;

    const meta = document.createElement('div');
    meta.className = 'text-xs';
    meta.textContent = `${row.fee} · Paga: ${row.payer}`;

    const note = document.createElement('div');
    note.className = 'text-[11px] dc-muted';
    note.textContent = row.note;

    item.append(title, meta, note);
    fragment.appendChild(item);
  });

  container.replaceChildren(fragment);
}

function calcVuelto() {
  const bill = parseDecimal(document.getElementById('vuelto-bill')?.value);
  const paid = parseDecimal(document.getElementById('vuelto-paid')?.value);
  const diff = paid - bill;
  const usdEl = document.getElementById('vuelto-result-usd');
  const bsEl = document.getElementById('vuelto-result-bs');

  if (diff >= 0) {
    const activeUsd = getActiveRate('USD');
    if (usdEl) usdEl.textContent = `$ ${formatNumber(diff, 2)} USD`;
    if (bsEl) bsEl.textContent = `o ${formatBs(diff * activeUsd)}`;
  } else {
    if (usdEl) usdEl.textContent = `Faltan $ ${formatNumber(Math.abs(diff), 2)} USD`;
    if (bsEl) bsEl.textContent = 'Monto insuficiente';
  }
}

function lookupHistoricalRate() {
  const dateInput = document.getElementById('calendar-date-picker')?.value;
  const box = document.getElementById('calendar-result-box');
  if (!dateInput || !box) return;

  const fragment = document.createDocumentFragment();
  const p1 = document.createElement('p');
  p1.className = 'font-bold text-purple-400';
  p1.textContent = `Fecha: ${dateInput}`;

  const p2 = document.createElement('p');
  p2.className = 'text-sm';
  p2.textContent = `Referencia actual USD BCV: ${formatBs(DC_STATE.rates.USD)}`;

  const p3 = document.createElement('p');
  p3.className = 'text-[11px] dc-muted';
  p3.textContent = 'Nota: sin histórico por fecha conectado; muestra la última referencia cargada.';

  fragment.append(p1, p2, p3);
  box.replaceChildren(fragment);
}

function setTextById(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function populateHistoryModal() {
  const { USD, EUR, USDT } = DC_STATE.rates;
  setTextById('hist-usd-val', `${formatNumber(USD, 2)} Bs`);
  setTextById('hist-eur-val', `${formatNumber(EUR, 2)} Bs`);
  setTextById('hist-usdt-val', `${formatNumber(USDT, 2)} Bs`);

  const gapEur = USD > 0 ? ((EUR / USD - 1) * 100).toFixed(2) : '0.00';
  const gapUsdt = USD > 0 ? ((USDT / USD - 1) * 100).toFixed(2) : '0.00';
  setTextById('hist-gap-eur', `${Number(gapEur) >= 0 ? '+' : ''}${gapEur}%`);
  setTextById('hist-gap-usdt', `${Number(gapUsdt) >= 0 ? '+' : ''}${gapUsdt}%`);
}

function populateRegionalModal() {
  setTextById('reg-brl', `${formatNumber(DC_STATE.rates.BRL, 2)} Bs.`);
  setTextById('reg-cop', `${formatNumber(DC_STATE.rates.COP, 4)} Bs.`);
  setTextById('reg-ars', `${formatNumber(DC_STATE.rates.ARS, 4)} Bs.`);
}

function generateReceipt() {
  const amount = parseDecimal(document.getElementById('main-amount')?.value) || 1;
  const resultVal = document.getElementById('main-result')?.textContent || '0,00';
  const resultSym = document.getElementById('result-symbol')?.textContent || 'Bs.';
  const rate = getActiveRate(DC_STATE.currency);
  const profile = DC_MOBILE_FEE_PROFILES[DC_STATE.mobileFeeMode] || DC_MOBILE_FEE_PROFILES.P2P;
  const baseLabel = DC_STATE.isVesToForeign
    ? `Bs. ${formatNumber(amount, 2)}`
    : `${getCurrencySymbol(DC_STATE.currency)} ${formatNumber(amount, 2)}`;

  setTextById('receipt-amount', `${resultSym} ${resultVal}`);
  setTextById(
    'receipt-details',
    `Base: ${baseLabel} · Tasa: ${formatBs(rate)} · ${profile.label} · ${DC_STATE.lastUpdatedLabel}`
  );
  openModal('modal-receipt');
}

async function renderReceiptCanvas() {
  const card = document.getElementById('receipt-card');
  if (!card || typeof html2canvas === 'undefined') return null;
  if (document.fonts?.ready) await document.fonts.ready;

  const isLight = document.documentElement.classList.contains('light');
  return html2canvas(card, {
    scale: 2,
    backgroundColor: isLight ? '#f4f6fb' : '#070a14',
    useCORS: true
  });
}

async function shareReceiptImage() {
  try {
    const canvas = await renderReceiptCanvas();
    if (!canvas) {
      showToast('No se pudo generar el recibo');
      return;
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      await downloadReceiptImage(canvas);
      showToast('Se descargó el PNG por compatibilidad');
      return;
    }

    const file = new File([blob], 'DayCambio-Recibo.png', { type: 'image/png' });
    if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
      await navigator.share({ files: [file] });
      showToast('Foto lista para enviar');
    } else {
      await downloadReceiptImage(canvas);
      showToast('Tu navegador no comparte archivos; se descargó el PNG');
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    showToast('No se pudo compartir el recibo');
  }
}

async function downloadReceiptImage(existingCanvas) {
  const canvas = existingCanvas || (await renderReceiptCanvas());
  if (!canvas) {
    showToast('No se pudo generar el recibo');
    return;
  }

  const link = document.createElement('a');
  link.download = 'DayCambio-Recibo.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast('Recibo descargado');
}

window.DayCambio = Object.freeze({
  version: '2026.12.30',
  state: DC_STATE,
  refreshRates: () => fetchLatestRates(true),
  setMobileFeeMode,
  setAccentTheme,
  toggleDarkMode
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    const openModalEl = document.querySelector('.dc-modal-backdrop.is-open');
    if (openModalEl?.id) {
      closeModal(openModalEl.id);
    }
  }
});

document.addEventListener('click', (event) => {
  if (event.target?.classList?.contains('dc-modal-backdrop')) {
    closeModal(event.target.id);
  }
});

window.addEventListener('DOMContentLoaded', () => {
  loadSavedTheme();
  updateInputSymbol();
  actualizarVistaTasas();
  fetchLatestRates(false);
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }
});
