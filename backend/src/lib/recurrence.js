const { deriveCreditCardPeriod } = require('./cardPeriod');

/**
 * Adiciona meses a uma string YYYY-MM-DD com clamping para o último dia do mês alvo.
 * Ex.: addMonthsDateStr('2026-01-31', 1) => '2026-02-28'
 */
function addMonthsDateStr(dateStr, monthsToAdd) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const targetFirst = new Date(Date.UTC(y, m - 1 + monthsToAdd, 1));
  const ty = targetFirst.getUTCFullYear();
  const tm = targetFirst.getUTCMonth();
  const daysInTarget = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const td = Math.min(d, daysInTarget);
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(td).padStart(2, '0')}`;
}

/**
 * Adiciona dias a uma string YYYY-MM-DD usando UTC para evitar saltos de fuso/horário de verão.
 */
function addDaysDateStr(dateStr, daysToAdd) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getWeekdayUtc(dateStr) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function resolveInvoicePeriod(dateStr, cardInfo) {
  if (!cardInfo || !cardInfo.closing_day) return null;
  return deriveCreditCardPeriod(dateStr, cardInfo.closing_day, cardInfo.due_day);
}

/**
 * Gera N ocorrências de um lançamento parcelado (2..120).
 */
function generateInstallmentOccurrences({ startDate, totalInstallments, cardInfo = null }) {
  const total = Math.min(120, Math.max(2, Math.floor(Number(totalInstallments) || 2)));
  const occurrences = [];

  for (let i = 0; i < total; i += 1) {
    const date = addMonthsDateStr(startDate, i);
    occurrences.push({
      date,
      invoice_period: resolveInvoicePeriod(date, cardInfo),
      installment_number: i + 1,
      installment_total: total,
    });
  }

  return occurrences;
}

/**
 * Gera ocorrências futuras de um lançamento recorrente com limites de segurança.
 * Portada e adaptada de _referencia_financeiro/src/shared/utils/recurrence.ts.
 */
function generateRecurrenceOccurrences({
  startDate,
  frequency = 'monthly',
  weekdays = null,
  horizonMonths = 3,
  count = null,
  maxOccurrences = 180,
  cardInfo = null,
}) {
  const baseDate = String(startDate).slice(0, 10);
  const safeHorizon = Math.min(24, Math.max(1, Math.floor(Number(horizonMonths) || 3)));
  const safeMax = Math.min(365, Math.max(1, Math.floor(Number(maxOccurrences) || 180)));
  const targetCount =
    count !== null && count !== undefined && count !== ''
      ? Math.min(120, Math.max(2, Math.floor(Number(count))))
      : null;

  const limitDate = addMonthsDateStr(baseDate, safeHorizon);
  const occurrences = [];

  if (frequency === 'monthly') {
    const total = targetCount ?? Math.min(safeHorizon, safeMax);
    for (let i = 0; i < total && occurrences.length < safeMax; i += 1) {
      const date = addMonthsDateStr(baseDate, i);
      occurrences.push({
        date,
        invoice_period: resolveInvoicePeriod(date, cardInfo),
        index: i,
      });
    }
    return occurrences;
  }

  if (frequency === 'weekly' || frequency === 'daily') {
    const stepDays = frequency === 'weekly' ? 7 : 1;
    let current = baseDate;
    let index = 0;
    while (occurrences.length < safeMax) {
      if (targetCount !== null) {
        if (occurrences.length >= targetCount) break;
      } else if (current >= limitDate) {
        break;
      }
      occurrences.push({
        date: current,
        invoice_period: resolveInvoicePeriod(current, cardInfo),
        index,
      });
      index += 1;
      current = addDaysDateStr(current, stepDays);
    }
    return occurrences;
  }

  if (frequency === 'custom_days') {
    const validDays = Array.isArray(weekdays)
      ? weekdays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [];
    const targetDays = new Set(validDays.length > 0 ? validDays : [getWeekdayUtc(baseDate)]);

    let current = baseDate;
    let index = 0;
    let guard = 0;
    while (occurrences.length < safeMax && guard < 1095) {
      if (targetCount !== null) {
        if (occurrences.length >= targetCount) break;
      } else if (current >= limitDate) {
        break;
      }

      if (targetDays.has(getWeekdayUtc(current))) {
        occurrences.push({
          date: current,
          invoice_period: resolveInvoicePeriod(current, cardInfo),
          index,
        });
        index += 1;
      }
      current = addDaysDateStr(current, 1);
      guard += 1;
    }
    return occurrences;
  }

  return [
    {
      date: baseDate,
      invoice_period: resolveInvoicePeriod(baseDate, cardInfo),
      index: 0,
    },
  ];
}

module.exports = {
  addMonthsDateStr,
  addDaysDateStr,
  generateInstallmentOccurrences,
  generateRecurrenceOccurrences,
};
