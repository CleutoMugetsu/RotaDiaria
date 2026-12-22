import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Landmark,
  CreditCard,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  Receipt,
  EyeOff,
  Wallet,
  ArrowLeftRight,
  FileText,
  CalendarClock,
  CalendarX2,
  Info,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CardInvoiceModal from '../components/CardInvoiceModal';
import TransactionModal from '../components/TransactionModal';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLOR_SWATCHES,
  buildInvoiceDueDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCurrentMonthString,
  getInitials,
  getLocalDateString,
  shiftMonth,
} from '../lib/constants';

function formatDay(value) {
  return String(value ?? '').padStart(2, '0');
}

export default function AccountsCardsPage({
  view = 'accounts',
  accounts,
  creditCards = [],
  categories = [],
  refreshKey,
  focusMonth = null,
  onFinanceChanged,
  onNavigateTransactions,
}) {
  const { maskCurrency } = usePrivacy();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [summary, setSummary] = useState(null);
  const [cardsForMonth, setCardsForMonth] = useState([]);
  const [error, setError] = useState('');

  const [accountModal, setAccountModal] = useState({ open: false, item: null });
  const [cardModal, setCardModal] = useState({ open: false, item: null });
  const [invoiceModalCard, setInvoiceModalCard] = useState(null);
  const [transferOriginAccount, setTransferOriginAccount] = useState(null);

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  useEffect(() => {
    if (focusMonth?.month && /^\d{4}-\d{2}$/.test(focusMonth.month)) {
      setMonth(focusMonth.month);
    }
  }, [focusMonth]);

  const load = useCallback(async () => {
    try {
      setError('');
      const [sumRes, cardsRes] = await Promise.all([
        api.getTransactionsSummary(month),
        api.getCreditCards(month),
      ]);
      setSummary(sumRes);
      setCardsForMonth(cardsRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar dados financeiros.');
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const orderedAccounts = useMemo(
    () =>
      [...accounts].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' })
      ),
    [accounts]
  );

  const orderedCards = useMemo(
    () =>
      [...cardsForMonth].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' })
      ),
    [cardsForMonth]
  );

  const totalCardsAvailable = useMemo(
    () => orderedCards.reduce((sum, c) => sum + (Number(c.available_limit) || 0), 0),
    [orderedCards]
  );
  const totalCardsLimit = useMemo(
    () => orderedCards.reduce((sum, c) => sum + (Number(c.limit_amount) || 0), 0),
    [orderedCards]
  );
  const totalInvoicesMonth = useMemo(
    () => orderedCards.reduce((sum, c) => sum + (Number(c.current_invoice) || 0), 0),
    [orderedCards]
  );

  async function handleRemoveAccount(acc) {
    if (!window.confirm(`Remover a conta "${acc.name}"? Todos os dados vinculados serão perdidos.`)) {
      return;
    }
    try {
      setError('');
      await api.deleteAccount(acc.id);
      await load();
      onFinanceChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao remover conta.');
    }
  }

  async function handleRemoveCard(card) {
    if (!window.confirm(`Remover o cartão "${card.name}"?`)) {
      return;
    }
    try {
      setError('');
      await api.deleteCreditCard(card.id);
      await load();
      onFinanceChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao remover cartão.');
    }
  }

  return (
    <div className="space-y-6">
      {view === 'accounts' ? (
        <>
          {/* Dedicated Accounts View (faithful ContaSilva accounts-page.tsx) */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Contas</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Saldos e movimentações das suas contas bancárias.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <Wallet className="h-4 w-4 text-indigo-500" />
                <div className="flex items-baseline gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Saldo geral
                  </span>
                  <span
                    className={`text-sm font-bold tabular-nums ${
                      (summary?.accounts_total_balance || 0) >= 0
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {maskCurrency(summary?.accounts_total_balance || 0)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAccountModal({ open: true, item: null })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500"
              >
                <Plus className="h-4 w-4" />
                Nova conta
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          {orderedAccounts.length === 0 ? (
            <div className="flex min-h-[42vh] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Landmark className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold">Nenhuma conta cadastrada</h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Cadastre sua primeira conta para começar a organizar saldos, transferências e extratos.
              </p>
              <button
                type="button"
                onClick={() => setAccountModal({ open: true, item: null })}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-4 w-4" />
                Nova conta
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {orderedAccounts.map((acc) => {
                const balance = Number(acc.current_balance) || 0;
                const balanceClass =
                  balance > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : balance < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100';

                return (
                  <article
                    key={acc.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-400/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
                          style={{ backgroundColor: acc.color || '#6366f1' }}
                        >
                          {getInitials(acc.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {acc.name}
                            </h3>
                            {acc.exclude_from_balance && (
                              <span
                                className="shrink-0 text-slate-400 hover:text-indigo-500"
                                title="Desconsiderada do saldo geral"
                              >
                                <Info className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Ativa
                            </span>
                            {acc.exclude_from_balance && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                <EyeOff className="h-2.5 w-2.5" />
                                Fora do saldo
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                        {ACCOUNT_TYPE_LABELS[acc.type] || acc.type}
                      </span>
                    </div>

                    <div className="mt-5 flex flex-1 flex-col gap-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Saldo</span>
                      <p className={`text-2xl font-bold tabular-nums ${balanceClass}`}>
                        {maskCurrency(balance, { signed: balance !== 0, isIncome: balance > 0 })}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3.5 text-xs font-semibold dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setAccountModal({ open: true, item: acc })}
                        className="inline-flex items-center gap-1 text-indigo-600 transition hover:opacity-80 dark:text-indigo-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        editar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTransactions?.({
                            month,
                            source: `acc:${acc.id}`,
                            search: '',
                          })
                        }
                        className="inline-flex items-center gap-1 text-indigo-600 transition hover:opacity-80 dark:text-indigo-400"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        extrato
                      </button>
                      <button
                        type="button"
                        onClick={() => setTransferOriginAccount(acc)}
                        className="inline-flex items-center gap-1 text-indigo-600 transition hover:opacity-80 dark:text-indigo-400"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        transferir
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAccount(acc)}
                        className="inline-flex items-center gap-1 text-red-600 transition hover:opacity-80 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        remover
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          {/* Dedicated Credit Cards View (faithful ContaSilva cards-page.tsx) */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Cartões de Crédito</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Acompanhe limites, fechamento e faturas mensais.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setMonth((m) => shiftMonth(m, -1))}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[138px] text-center text-sm font-semibold">
                  {formatMonthLabel(month)}
                </span>
                <button
                  type="button"
                  onClick={() => setMonth((m) => shiftMonth(m, 1))}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCardModal({ open: true, item: null })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500"
              >
                <Plus className="h-4 w-4" />
                Novo cartão
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Compact cards summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Faturas em {formatMonthLabel(month)}
                </span>
                <Receipt className="h-4 w-4 text-indigo-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {maskCurrency(totalInvoicesMonth)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Limite Total
                </span>
                <CreditCard className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {maskCurrency(totalCardsLimit)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Limite Disponível
                </span>
                <CreditCard className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {maskCurrency(totalCardsAvailable)}
              </p>
            </div>
          </div>

          {orderedCards.length === 0 ? (
            <div className="flex min-h-[42vh] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <CreditCard className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold">Nenhum cartão cadastrado</h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Adicione seu primeiro cartão para acompanhar limites e faturas com mais controle.
              </p>
              <button
                type="button"
                onClick={() => setCardModal({ open: true, item: null })}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-4 w-4" />
                Novo cartão
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {orderedCards.map((card) => {
                const limit = Number(card.limit_amount) || 0;
                const used = Number(card.used_limit) || 0;
                const available = Number(card.available_limit) || Math.max(limit - used, 0);
                const usedPct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                const exceeded = usedPct >= 85;
                const isPaid = card.invoice_status === 'paid';
                const dueDate = buildInvoiceDueDate(month, card.due_day);
                const relDate = isPaid
                  ? formatRelativeFinancialDate(card.paid_at, 'paid')
                  : formatRelativeFinancialDate(dueDate, 'due');

                return (
                  <article
                    key={card.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-400/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/50"
                  >
                    {/* Header */}
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm"
                            style={{ backgroundColor: card.color || '#a855f7' }}
                          >
                            <CreditCard className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {card.name}
                            </h3>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Ativo
                            </span>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            isPaid
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isPaid ? 'Paga' : 'Aberta'}
                        </span>
                      </div>

                      {/* Closing / Due band (faithful card-item.tsx) */}
                      <div className="flex items-center justify-between rounded-xl bg-indigo-500/10 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-indigo-500/10 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarX2 className="h-3.5 w-3.5 text-indigo-500" />
                          Fecha{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            dia {formatDay(card.closing_day)}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 text-indigo-500" />
                          Vence{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            dia {formatDay(card.due_day)}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Content */}
                    <div className="mt-4 flex flex-1 flex-col gap-4">
                      <div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Fatura de {formatMonthLabel(month)}
                        </span>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="text-xl font-bold tabular-nums text-sky-600 dark:text-sky-400">
                            {maskCurrency(card.current_invoice || 0)}
                          </span>
                          {relDate && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              • {relDate}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Limite total
                          </span>
                          <span className="truncate text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {maskCurrency(limit)}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Utilizado
                          </span>
                          <span className="truncate text-xs font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                            {maskCurrency(used)}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Disponível
                          </span>
                          <span className="truncate text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {maskCurrency(available)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all ${
                              exceeded ? 'bg-red-500' : ''
                            }`}
                            style={{
                              width: `${usedPct}%`,
                              backgroundColor: exceeded ? undefined : card.color || '#6366f1',
                            }}
                          />
                        </div>
                        <span
                          className={`text-xs ${
                            exceeded
                              ? 'font-semibold text-red-500'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {usedPct}% utilizado
                        </span>
                      </div>
                    </div>

                    {/* Footer inline actions */}
                    <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3.5 text-xs font-semibold dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setCardModal({ open: true, item: card })}
                        className="inline-flex items-center gap-1 text-indigo-600 transition hover:opacity-80 dark:text-indigo-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setInvoiceModalCard(card)}
                        className="inline-flex items-center gap-1 text-indigo-600 transition hover:opacity-80 dark:text-indigo-400"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        fatura
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCard(card)}
                        className="inline-flex items-center gap-1 text-red-600 transition hover:opacity-80 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        remover
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {accountModal.open && (
        <AccountModal
          item={accountModal.item}
          onClose={() => setAccountModal({ open: false, item: null })}
          onSaved={async () => {
            setAccountModal({ open: false, item: null });
            await load();
            onFinanceChanged?.();
          }}
        />
      )}

      {cardModal.open && (
        <CreditCardModal
          item={cardModal.item}
          onClose={() => setCardModal({ open: false, item: null })}
          onSaved={async () => {
            setCardModal({ open: false, item: null });
            await load();
            onFinanceChanged?.();
          }}
        />
      )}

      {invoiceModalCard && (
        <CardInvoiceModal
          card={invoiceModalCard}
          period={month}
          accounts={accounts}
          onClose={() => setInvoiceModalCard(null)}
          onChanged={async () => {
            await load();
            onFinanceChanged?.();
          }}
        />
      )}

      {transferOriginAccount && (
        <TransactionModal
          item={null}
          defaultType="transfer"
          defaultOriginAccountId={transferOriginAccount.id}
          defaultDate={month === getCurrentMonthString() ? getLocalDateString() : `${month}-01`}
          categories={financeCategories}
          accounts={accounts}
          creditCards={creditCards}
          onClose={() => setTransferOriginAccount(null)}
          onSaved={async () => {
            setTransferOriginAccount(null);
            await load();
            onFinanceChanged?.();
          }}
        />
      )}
    </div>
  );
}

function AccountModal({ item, onClose, onSaved }) {
  const isEdit = Boolean(item?.id);
  const [form, setForm] = useState({
    name: item?.name || '',
    type: item?.type || 'checking',
    initial_balance: item?.initial_balance !== undefined ? String(item.initial_balance) : '0',
    color: item?.color || '#3b82f6',
    exclude_from_balance: Boolean(item?.exclude_from_balance),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Informe o nome da conta.');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        type: form.type,
        initial_balance: Number(form.initial_balance) || 0,
        color: form.color,
        exclude_from_balance: Boolean(form.exclude_from_balance),
      };
      if (isEdit) await api.updateAccount(item.id, payload);
      else await api.createAccount(payload);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar conta.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Excluir a conta "${item.name}"?`)) return;
    try {
      await api.deleteAccount(item.id);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao excluir conta.');
    }
  }

  return (
    <ModalShell title={isEdit ? 'Editar Conta' : 'Nova Conta'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="acc-name" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Nome da conta
          </label>
          <input
            id="acc-name"
            name="name"
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Ex.: Nubank, Banco do Brasil, Carteira..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-type" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Tipo
            </label>
            <select
              id="acc-type"
              name="type"
              value={form.type}
              onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="acc-balance" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Saldo inicial (R$)
            </label>
            <input
              id="acc-balance"
              name="initial_balance"
              type="number"
              step="0.01"
              value={form.initial_balance}
              onChange={(e) => setForm((p) => ({ ...p, initial_balance: e.target.value }))}
              placeholder="0,00"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setForm((p) => ({ ...p, color: swatch }))}
              className={`h-7 w-7 rounded-full ${
                form.color === swatch
                  ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                  : ''
              }`}
              style={{ backgroundColor: swatch }}
              aria-label={`Selecionar cor ${swatch}`}
            />
          ))}
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <input
            type="checkbox"
            checked={form.exclude_from_balance}
            onChange={(e) =>
              setForm((p) => ({ ...p, exclude_from_balance: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
          />
          <span>
            <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
              Excluir do saldo geral
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              Ideal para reserva de emergência ou investimentos que não devem somar no saldo corrente.
            </span>
          </span>
        </label>
        <div className="flex items-center justify-between pt-2">
          <div>
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

function CreditCardModal({ item, onClose, onSaved }) {
  const isEdit = Boolean(item?.id);
  const [form, setForm] = useState({
    name: item?.name || '',
    limit_amount: item?.limit_amount !== undefined ? String(item.limit_amount) : '',
    closing_day: item?.closing_day !== undefined ? String(item.closing_day) : '25',
    due_day: item?.due_day !== undefined ? String(item.due_day) : '5',
    color: item?.color || '#a855f7',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Informe o nome do cartão.');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        limit_amount: Number(form.limit_amount) || 0,
        closing_day: Number(form.closing_day),
        due_day: Number(form.due_day),
        color: form.color,
      };
      if (isEdit) await api.updateCreditCard(item.id, payload);
      else await api.createCreditCard(payload);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar cartão.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Excluir o cartão "${item.name}"?`)) return;
    try {
      await api.deleteCreditCard(item.id);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao excluir cartão.');
    }
  }

  return (
    <ModalShell title={isEdit ? 'Editar Cartão' : 'Novo Cartão de Crédito'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="card-name" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Nome do cartão
          </label>
          <input
            id="card-name"
            name="name"
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="Ex.: Cartão Nubank, Itaú..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            autoFocus
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="card-limit" className="mb-1 block text-[11px] text-slate-500">
              Limite (R$)
            </label>
            <input
              id="card-limit"
              name="limit_amount"
              type="number"
              min="0"
              step="0.01"
              value={form.limit_amount}
              onChange={(e) => setForm((p) => ({ ...p, limit_amount: e.target.value }))}
              placeholder="0,00"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label htmlFor="card-closing" className="mb-1 block text-[11px] text-slate-500">
              Fechamento
            </label>
            <input
              id="card-closing"
              name="closing_day"
              type="number"
              min="1"
              max="31"
              value={form.closing_day}
              onChange={(e) => setForm((p) => ({ ...p, closing_day: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label htmlFor="card-due" className="mb-1 block text-[11px] text-slate-500">
              Vencimento
            </label>
            <input
              id="card-due"
              name="due_day"
              type="number"
              min="1"
              max="31"
              value={form.due_day}
              onChange={(e) => setForm((p) => ({ ...p, due_day: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setForm((p) => ({ ...p, color: swatch }))}
              className={`h-7 w-7 rounded-full ${
                form.color === swatch
                  ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                  : ''
              }`}
              style={{ backgroundColor: swatch }}
              aria-label={`Selecionar cor ${swatch}`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between pt-2">
          <div>
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
                Excluir
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

function ModalShell({ title, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function ErrorBox({ message }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
