const DC_STORAGE = {
  theme: 'daycambio_theme_mode',
  accent: 'daycambio_neon',
  customRate: 'daycambio_custom_rate',
  igtf: 'daycambio_igtf'
};

const DC_MIN_MOBILE_FEE = 14.0;
const DC_ALLOWED_ACCENTS = ['#00f5d4', '#a855f7', '#ec4899', '#38bdf8'];
const DC_CURRENCY_SYMBOLS = {
  EUR: '€',
  BRL: 'R$',
  COP: 'COL$',
  ARS: 'ARS$',
  CUSTOM: '★',
  USD: '$',
  USDT: '₮',
  VES: 'Bs.'
};

let dcToastTimer = null;
let dcLastNotifiedRate = null;

function loadCustomRate() {
  const raw = String(localStorage.getItem(DC_STORAGE.customRate) || '').replace(',', '.');
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 900.0;
}

const initialCustomRate = loadCustomRate();

const DC_STATE = {
  currency: 'USD',
  isVesToForeign: false,
  rateMode: 'today', // 'today' | 'tomorrow'
  igtfEnabled: localStorage.getItem(DC_STORAGE.igtf) === 'true',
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
  return upper === 'MYRATE' ? 'CUSTOM' : upper;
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

  container.innerHTML = '';
  const toast = document.createElement('div');
  toast.className = 'dc-toast';
  toast.textContent = message;
  container.appendChild(toast);

  clearTimeout(dcToastTimer);
  dcToastTimer = setTimeout(() => {
    toast.remove();
  }, 2600);
}

function hexToRgba(hex, alpha = 0.25) {
  const clean = String(hex || '#00f5d4').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const intVal = Number.parseInt(full, 16);
  if (Number.isNaN(intVal)) return `rgba(0, 245, 212, ${alpha})`;

  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function setAccentTheme(hex) {
  const lower = String(hex || '').trim().toLowerCase();
  const safeHex = DC_ALLOWED_ACCENTS.includes(lower) ? lower : '#00f5d4';

  document.documentElement.style.setProperty('--dc-accent', safeHex);
  document.documentElement.style.setProperty('--dc-accent-glow', hexToRgba(safeHex, 0.28));
  localStorage.setItem(DC_STORAGE.accent, safeHex);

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
  localStorage.setItem(DC_STORAGE.theme, light ? 'light' : 'dark');
}

function toggleDarkMode() {
  const nextIsLight = !document.documentElement.classList.contains('light');
  applyThemeMode(nextIsLight);
}

function loadSavedTheme() {
  const savedMode = localStorage.getItem(DC_STORAGE.theme);
  const isLight = savedMode === 'light' || savedMode === 'true';
  applyThemeMode(isLight);

  const savedAccent = localStorage.getItem(DC_STORAGE.accent) || '#00f5d4';
  setAccentTheme(savedAccent);

  const switchBtn = document.getElementById('switch-igtf');
  if (switchBtn) {
    switchBtn.setAttribute('aria-pressed', String(DC_STATE.igtfEnabled));
    switchBtn.classList.toggle('is-checked', DC_STATE.igtfEnabled);
  }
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
  document.querySelectorAll('.dc-tab').forEach((btn) => btn.classList.remove('is-active'));
  document.getElementById(`tab-${DC_STATE.currency}`)?.classList.add('is-active');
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

function toggleIGTF() {
  DC_STATE.igtfEnabled = !DC_STATE.igtfEnabled;
  localStorage.setItem(DC_STORAGE.igtf, String(DC_STATE.igtfEnabled));

  const btn = document.getElementById('switch-igtf');
  if (btn) {
    btn.setAttribute('aria-pressed', String(DC_STATE.igtfEnabled));
    btn.classList.toggle('is-checked', DC_STATE.igtfEnabled);
  }
  calculateConversion();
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
  const icon = document.getElementById('refresh-icon');
  if (icon) icon.classList.add('animate-spin');

  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const bcv = data.find((d) => d.fuente === 'oficial' || d.key === 'oficial');
      const paralelo = data.find(
        (d) =>
          d.fuente === 'paralelo' ||
          d.key === 'enparalelovzla' ||
          d.titulo?.toLowerCase().includes('paralelo')
      );

      if (bcv && Number.isFinite(Number(bcv.promedio))) {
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

      if (paralelo && Number.isFinite(Number(paralelo.promedio))) {
        DC_STATE.rates.USDT = Number(paralelo.promedio);
      }

      if (showFeedback) showToast('Tasas actualizadas');
    } else if (showFeedback) {
      showToast('No se pudo actualizar; usando respaldo');
    }
  } catch {
    if (showFeedback) showToast('Sin conexión; usando tasas locales');
  } finally {
    if (icon) icon.classList.remove('animate-spin');
  }

  actualizarVistaTasas();
}

function actualizarVistaTasas() {
  const activeUsd = getActiveRate('USD');
  const activeEur = getActiveRate('EUR');
  const activeUsdt = DC_STATE.rates.USDT;

  const usdEl = document.getElementById('rate-usd');
  const eurEl = document.getElementById('rate-eur');
  const usdtEl = document.getElementById('rate-usdt');

  if (usdEl) usdEl.textContent = formatNumber(activeUsd, 2);
  if (eurEl) eurEl.textContent = formatNumber(activeEur, 2);
  if (usdtEl) usdtEl.textContent = formatNumber(activeUsdt, 2);

  const today = new Date().toLocaleDateString('es-VE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const modeLabel = DC_STATE.rateMode === 'tomorrow' ? 'Tasa Mañana (Est.)' : 'Tasa Hoy';
  DC_STATE.lastUpdatedLabel = `Actualizado · ${today} (${modeLabel})`;

  const dateLabel = document.getElementById('update-date-label');
  if (dateLabel) dateLabel.textContent = DC_STATE.lastUpdatedLabel;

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
  const amount = parseDecimal(input ? input.value : 0);
  const currentRate = getActiveRate(DC_STATE.currency);
  const decimals = DC_STATE.currency === 'COP' || DC_STATE.currency === 'ARS' ? 4 : 2;

  const refLabel = document.getElementById('rate-reference-label');
  if (refLabel) {
    refLabel.textContent = `1 ${DC_STATE.currency} = ${formatNumber(currentRate, decimals)} Bs.`;
  }

  const resSymbol = document.getElementById('result-symbol');
  const resVal = document.getElementById('main-result');
  const feeBankEl = document.getElementById('fee-bank');
  const feeMobileEl = document.getElementById('fee-mobile');
  const feeIgtfEl = document.getElementById('fee-igtf-val');
  const totalFeesEl = document.getElementById('total-with-fees');

  if (DC_STATE.isVesToForeign) {
    const convertedForeign = currentRate > 0 ? amount / currentRate : 0;
    if (resSymbol) resSymbol.textContent = getCurrencySymbol(DC_STATE.currency);
    if (resVal) resVal.textContent = formatNumber(convertedForeign, 2);

    if (feeBankEl) feeBankEl.textContent = 'No aplica';
    if (feeMobileEl) feeMobileEl.textContent = 'No aplica';
    if (feeIgtfEl) feeIgtfEl.textContent = 'No aplica';
    if (totalFeesEl) {
      totalFeesEl.textContent = `${getCurrencySymbol(DC_STATE.currency)} ${formatNumber(convertedForeign, 2)}`;
    }
    return;
  }

  const baseBs = amount * currentRate;
  const bankFee = baseBs * 0.01;
  const mobileFee = amount > 0 ? Math.max(baseBs * 0.005, DC_MIN_MOBILE_FEE) : DC_MIN_MOBILE_FEE;

  const isIgtfEligible =
    DC_STATE.igtfEnabled &&
    (DC_STATE.currency === 'USD' || DC_STATE.currency === 'EUR' || DC_STATE.currency === 'USDT');
  const igtfFee = isIgtfEligible ? baseBs * 0.03 : 0;
  const totalWithBankAndIgtf = baseBs + bankFee + igtfFee;

  if (resSymbol) resSymbol.textContent = 'Bs.';
  if (resVal) resVal.textContent = formatNumber(baseBs, 2);

  if (feeBankEl) feeBankEl.textContent = formatBs(bankFee);
  if (feeMobileEl) feeMobileEl.textContent = formatBs(mobileFee);
  if (feeIgtfEl) feeIgtfEl.textContent = formatBs(igtfFee);
  if (totalFeesEl) totalFeesEl.textContent = formatBs(totalWithBankAndIgtf);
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

  const modal = document.getElementById(id);
  if (!modal) return;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.classList.add('is-open');
}

function closeModal(id) {
  if (!id) return;
  document.getElementById(id)?.classList.remove('is-open');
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

  box.textContent = '';

  const p1 = document.createElement('p');
  p1.className = 'font-bold text-purple-400';
  p1.textContent = `Fecha: ${dateInput}`;

  const p2 = document.createElement('p');
  p2.className = 'text-sm';
  p2.textContent = `Referencia actual USD BCV: ${formatBs(DC_STATE.rates.USD)}`;

  const p3 = document.createElement('p');
  p3.className = 'text-[11px] dc-muted';
  p3.textContent = 'Nota: sin histórico por fecha conectado; muestra la última referencia cargada.';

  box.append(p1, p2, p3);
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
  const baseLabel = DC_STATE.isVesToForeign
    ? `Bs. ${formatNumber(amount, 2)}`
    : `${getCurrencySymbol(DC_STATE.currency)} ${formatNumber(amount, 2)}`;

  setTextById('receipt-amount', `${resultSym} ${resultVal}`);
  setTextById(
    'receipt-details',
    `Base: ${baseLabel} · Tasa: ${formatBs(rate)} · ${DC_STATE.lastUpdatedLabel}`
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

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    document.querySelectorAll('.dc-modal-backdrop.is-open').forEach((modal) => {
      modal.classList.remove('is-open');
    });
  }
});

document.addEventListener('click', (event) => {
  if (event.target.classList?.contains('dc-modal-backdrop')) {
    event.target.classList.remove('is-open');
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
