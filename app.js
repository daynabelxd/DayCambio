const DC_STORAGE = {
  theme: 'daycambio_lightmode',
  accent: 'daycambio_accent',
  customRate: 'daycambio_custom_rate',
  igtf: 'daycambio_igtf'
};

const DC_MIN_MOBILE_FEE = 14.0;

function loadCustomRate() {
  const parsed = Number.parseFloat(localStorage.getItem(DC_STORAGE.customRate));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 900.0;
}

const DC_STATE = {
  currency: 'USD',
  isVesToForeign: false,
  rateMode: 'today', // 'today' | 'tomorrow'
  igtfEnabled: localStorage.getItem(DC_STORAGE.igtf) === 'true',
  customRate: loadCustomRate(),
  rates: {
    USD: 880.12,
    EUR: 985.73,
    USDT: 1002.65,
    BRL: 158.42,
    COP: 0.21,
    ARS: 0.73,
    CUSTOM: loadCustomRate(),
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
  const upper = String(code).toUpperCase();
  return upper === 'MYRATE' ? 'CUSTOM' : upper;
}

function parseDecimal(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : 0;
  if (!value) return 0;
  const cleaned = String(value).trim().replace(/\s+/g, '').replace(',', '.');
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
}

function hexToRgba(hex, alpha = 0.25) {
  const clean = (hex || '#a855f7').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const intVal = Number.parseInt(full, 16);
  if (Number.isNaN(intVal)) return `rgba(168, 85, 247, ${alpha})`;
  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function setAccentTheme(hex) {
  document.documentElement.style.setProperty('--dc-accent', hex);
  document.documentElement.style.setProperty('--dc-accent-glow', hexToRgba(hex, 0.28));
  localStorage.setItem(DC_STORAGE.accent, hex);

  document.querySelectorAll('.dc-dot').forEach((dot) => {
    const bg = (dot.style.background || '').toLowerCase();
    dot.classList.toggle('is-active', bg.includes(String(hex).toLowerCase()));
  });
}

function applyThemeMode(isLight) {
  document.body.classList.toggle('light', isLight);
  document.documentElement.classList.toggle('dark', !isLight);
  localStorage.setItem(DC_STORAGE.theme, isLight ? 'true' : 'false');
}

function toggleDarkMode() {
  const nextIsLight = !document.body.classList.contains('light');
  applyThemeMode(nextIsLight);
}

function loadSavedTheme() {
  const isLight = localStorage.getItem(DC_STORAGE.theme) === 'true';
  applyThemeMode(isLight);

  const savedAccent = localStorage.getItem(DC_STORAGE.accent) || '#a855f7';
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
  const symbols = {
    EUR: '€',
    BRL: 'R$',
    COP: 'COL$',
    ARS: 'ARS$',
    CUSTOM: '★',
    USD: '$',
    USDT: '₮',
    VES: 'Bs.'
  };
  return symbols[normalizeCurrency(currency)] || '$';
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
    if (dirElem) dirElem.textContent = `Bs. ➔ ${DC_STATE.currency}`;
    return;
  }

  if (symElem) symElem.textContent = getCurrencySymbol(DC_STATE.currency);
  if (labelElem) labelElem.textContent = `Monto en ${DC_STATE.currency}`;
  if (dirElem) dirElem.textContent = `${DC_STATE.currency} ➔ Bs.`;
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
  } catch (err) {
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
    oldRate &&
    oldRate !== newRate
  ) {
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

  const refLabel = document.getElementById('rate-reference-label');
  if (refLabel) {
    refLabel.textContent = `1 ${DC_STATE.currency} = ${formatNumber(currentRate, 2)} Bs.`;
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

    if (feeBankEl) feeBankEl.textContent = formatBs(0);
    if (feeMobileEl) feeMobileEl.textContent = formatBs(DC_MIN_MOBILE_FEE);
    if (feeIgtfEl) feeIgtfEl.textContent = formatBs(0);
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

function copyResult() {
  const sym = document.getElementById('result-symbol')?.textContent || 'Bs.';
  const val = document.getElementById('main-result')?.textContent || '0,00';
  const text = `${sym} ${val}`;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Resultado copiado'));
  } else {
    showToast(text);
  }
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
    if (bsEl) bsEl.textContent = `ó ${formatBs(diff * activeUsd)}`;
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

function populateHistoryModal() {
  const usd = DC_STATE.rates.USD;
  const eur = DC_STATE.rates.EUR;
  const usdt = DC_STATE.rates.USDT;

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('hist-usd-val', `${formatNumber(usd, 2)} Bs`);
  setText('hist-eur-val', `${formatNumber(eur, 2)} Bs`);
  setText('hist-usdt-val', `${formatNumber(usdt, 2)} Bs`);

  const gapEur = usd > 0 ? ((eur / usd - 1) * 100).toFixed(2) : '0.00';
  const gapUsdt = usd > 0 ? ((usdt / usd - 1) * 100).toFixed(2) : '0.00';
  setText('hist-gap-eur', `${Number(gapEur) >= 0 ? '+' : ''}${gapEur}%`);
  setText('hist-gap-usdt', `${Number(gapUsdt) >= 0 ? '+' : ''}${gapUsdt}%`);
}

function populateRegionalModal() {
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('reg-brl', `${formatNumber(DC_STATE.rates.BRL, 2)} Bs.`);
  setText('reg-cop', `${formatNumber(DC_STATE.rates.COP, 4)} Bs.`);
  setText('reg-ars', `${formatNumber(DC_STATE.rates.ARS, 4)} Bs.`);
}

function generateReceipt() {
  const amount = parseDecimal(document.getElementById('main-amount')?.value) || 1;
  const resultVal = document.getElementById('main-result')?.textContent || '0,00';
  const resultSym = document.getElementById('result-symbol')?.textContent || 'Bs.';
  const rate = getActiveRate(DC_STATE.currency);

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('receipt-amount', `${resultSym} ${resultVal}`);
  setText(
    'receipt-details',
    `Base: ${getCurrencySymbol(DC_STATE.currency)} ${formatNumber(amount, 2)} · Tasa: ${formatBs(rate)} · ${DC_STATE.lastUpdatedLabel}`
  );
  openModal('modal-receipt');
}

async function shareReceiptImage() {
  const card = document.getElementById('receipt-card');
  if (!card || typeof html2canvas === 'undefined') return;
  try {
    const canvas = await html2canvas(card, { scale: 2 });
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'DayCambio-Recibo.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'DayCambio',
          text: 'Recibo generado por DayCambio'
        });
      } else {
        downloadReceiptImage(canvas);
      }
    }, 'image/png');
  } catch (err) {
    showToast('No se pudo compartir el recibo');
  }
}

function downloadReceiptImage(existingCanvas) {
  const triggerDownload = (canvas) => {
    const link = document.createElement('a');
    link.download = 'DayCambio-Recibo.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Recibo descargado');
  };

  if (existingCanvas) {
    triggerDownload(existingCanvas);
    return;
  }

  const card = document.getElementById('receipt-card');
  if (!card || typeof html2canvas === 'undefined') return;
  html2canvas(card, { scale: 2 }).then(triggerDownload);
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
