/**
 * Retorna o próximo período no formato YYYY-MM.
 */
function getNextPeriod(period) {
  const [yearStr, monthStr] = String(period).split('-');
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month)) {
    throw new Error(`Período inválido: ${period}`);
  }
  const dt = new Date(year, month, 1, 12, 0, 0, 0); // month é 1-indexed, então já cai no próximo mês
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Deriva o período da fatura (YYYY-MM) para uma compra no cartão de crédito
 * com base no dia de fechamento (closingDay) e dia de vencimento (dueDay).
 *
 * Regras (portadas do projeto de referência):
 * 1. Se o dia da compra >= closingDay: entra no próximo ciclo (+1 mês).
 * 2. Se dueDay < closingDay: a fatura vence no mês seguinte ao fechamento (+1 mês).
 */
function deriveCreditCardPeriod(purchaseDate, closingDay, dueDay) {
  if (!purchaseDate || !/^\d{4}-\d{2}-\d{2}/.test(String(purchaseDate))) {
    return null;
  }

  const datePart = String(purchaseDate).slice(0, 10);
  let period = datePart.slice(0, 7);

  const closingDayNum = Number.parseInt(closingDay, 10);
  if (Number.isNaN(closingDayNum) || closingDayNum < 1 || closingDayNum > 31) {
    return period;
  }

  const purchaseDayNum = Number.parseInt(datePart.slice(8, 10), 10);
  if (!Number.isNaN(purchaseDayNum) && purchaseDayNum >= closingDayNum) {
    period = getNextPeriod(period);
  }

  const dueDayNum = Number.parseInt(dueDay, 10);
  if (!Number.isNaN(dueDayNum) && dueDayNum >= 1 && dueDayNum <= 31 && dueDayNum < closingDayNum) {
    period = getNextPeriod(period);
  }

  return period;
}

module.exports = {
  getNextPeriod,
  deriveCreditCardPeriod,
};
