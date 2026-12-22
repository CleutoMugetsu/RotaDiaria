import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Landmark,
  CreditCard,
  TrendingUp,
  TrendingDown,
  Wallet,
  Scale,
  CheckCircle2,
  Clock,
  Pencil,
  Trash2,
  X,
  Search,
  AlertCircle,
  Ticket,
  Receipt,
  EyeOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CardInvoiceModal from '../components/CardInvoiceModal';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLOR_SWATCHES,
  buildInvoiceDueDate,
  formatDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCategoryIcon,
  getCurrentMonthString,
  getLocalDateString,
  isOverdue,
  shiftMonth,
} from '../lib/constants';

export default function FinancePage({
  categories,
  accounts,
  creditCards,
  refreshKey,
  onFinanceChanged,
  onNavigateTickets,
}) {
  const { maskCurrency } = usePrivacy();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [summary, setSummary] = useState(null);
  const [cardsForMonth, setCardsForMonth] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSource, setFilterSource] = useState(''); // 'acc:id' | 'card:id'

  // Modals
  const [txModal, setTxModal] = useState({ open: false, item: null });
  const [accountModal, setAccountModal] = useState({ open: false, item: null });
  const [cardModal, setCardModal] = useState({ open: false, item: null });
  const [invoiceModalCard, setInvoiceModalCard] = useState(null);

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  const load = useCallback(async () => {
    try {
      setError('');
      const params = { month };
      if (search.trim()) params.search = search.trim();
      if (filterType) params.type = filterType;
      if (filterStatus) params.status = filterStatus;
      if (filterSource.startsWith('acc:')) params.account_id = filterSource.slice(4);
      if (filterSource.startsWith('card:')) params.credit_card_id = filterSource.slice(5);

      const [sumRes, cardsRes, txRes] = await Promise.all([
        api.getTransactionsSummary(month),
        api.getCreditCards(month),
        api.getTransactions(params),
      ]);
      setSummary(sumRes);
      setCardsForMonth(cardsRes || []);
      setTransactions(txRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar dados financeiros.');
    } finally {
      setLoading(false);
    }
  }, [month, search, filterType, filterStatus, filterSource]);

  useEffect(() => {
    const t = setTimeout(load, 100);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  const groupedTransactions = useMemo(() => {
    const map = new Map();
    transactions.forEach((tx) => {
      const key = String(tx.date).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tx);
    });
    return Array.from(map.entries());
  }, [transactions]);

  async function handleToggleStatus(tx) {
    try {
      await api.toggleTransactionStatus(tx.id);
      await load();
      onFinanceChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar lançamento.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Contas, cartões de crédito e fluxo de caixa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[148px] text-center text-sm font-semibold">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setTxModal({ open: true, item: null })}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            Novo Lançamento
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Receita do Mês
            </span>
            <TrendingUp className="h-5 w-5 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {maskCurrency(summary?.income_total || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Recebido: {maskCurrency(summary?.income_paid || 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Despesa do Mês
            </span>
            <TrendingDown className="h-5 w-5 text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-600 dark:text-red-400">
            {maskCurrency(summary?.expense_total || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pago: {maskCurrency(summary?.expense_paid || 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Balanço Previsto
            </span>
            <Scale className="h-5 w-5 text-indigo-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.projected_balance || 0) >= 0
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {maskCurrency(summary?.projected_balance || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Realizado: {maskCurrency(summary?.month_balance || 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Saldo Geral (Contas)
            </span>
            <Wallet className="h-5 w-5 text-amber-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.accounts_total_balance || 0) >= 0
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {maskCurrency(summary?.accounts_total_balance || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {accounts.length} conta(s) ativa(s)
          </p>
        </div>
      </div>

      {/* Accounts & Credit Cards */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Accounts */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-blue-500" />
              <h2 className="text-base font-semibold">Contas</h2>
            </div>
            <button
              type="button"
              onClick={() => setAccountModal({ open: true, item: null })}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova Conta
            </button>
          </div>

          {accounts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhuma conta cadastrada. Crie sua conta corrente, poupança ou carteira.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                  style={{ borderLeftWidth: '4px', borderLeftColor: acc.color }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{acc.name}</p>
                        {acc.exclude_from_balance && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                            title="Esta conta não entra no Saldo Geral"
                          >
                            <EyeOff className="h-2.5 w-2.5" />
                            Fora do saldo
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ACCOUNT_TYPE_LABELS[acc.type] || acc.type}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAccountModal({ open: true, item: acc })}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                      title="Editar conta"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p
                    className={`mt-2.5 text-lg font-bold tabular-nums ${
                      acc.current_balance >= 0
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {maskCurrency(acc.current_balance)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Credit Cards */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-purple-500" />
              <h2 className="text-base font-semibold">Cartões de Crédito</h2>
            </div>
            <button
              type="button"
              onClick={() => setCardModal({ open: true, item: null })}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Cartão
            </button>
          </div>

          {cardsForMonth.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhum cartão cadastrado. Controle limite disponível e fatura mensal.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {cardsForMonth.map((card) => {
                const usedPct =
                  card.limit_amount > 0
                    ? Math.min(100, Math.round((card.used_limit / card.limit_amount) * 100))
                    : 0;
                const isPaid = card.invoice_status === 'paid';
                const dueDate = buildInvoiceDueDate(month, card.due_day);
                const relDate = isPaid
                  ? formatRelativeFinancialDate(card.paid_at, 'paid')
                  : formatRelativeFinancialDate(dueDate, 'due');
                return (
                  <div
                    key={card.id}
                    className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                    style={{ borderLeftWidth: '4px', borderLeftColor: card.color }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold">{card.name}</p>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                              isPaid
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isPaid ? 'Paga' : 'Aberta'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {relDate || `Fecha ${card.closing_day} • Vence ${card.due_day}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCardModal({ open: true, item: card })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                        title="Editar cartão"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-baseline justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Fatura atual</span>
                      <span className="font-bold text-purple-600 dark:text-purple-400">
                        {maskCurrency(card.current_invoice)}
                      </span>
                    </div>

                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${usedPct}%`,
                          backgroundColor: usedPct >= 85 ? '#ef4444' : card.color,
                        }}
                      />
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Disp.: {maskCurrency(card.available_limit)}</span>
                      <span>{usedPct}% usado</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInvoiceModalCard(card)}
                      className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      {isPaid ? 'Ver Fatura' : card.current_invoice > 0 ? 'Ver / Pagar Fatura' : 'Ver Fatura'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Cash Flow / Transactions */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Fluxo de Caixa ({transactions.length})</h2>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar lançamento..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Receitas e Despesas</option>
            <option value="income">Apenas Receitas</option>
            <option value="expense">Apenas Despesas</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Pagos e Pendentes</option>
            <option value="pending">Apenas Pendentes</option>
            <option value="paid">Apenas Pagos</option>
          </select>

          <select
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Todas contas / cartões</option>
            {accounts.map((a) => (
              <option key={`acc-${a.id}`} value={`acc:${a.id}`}>
                Conta: {a.name}
              </option>
            ))}
            {creditCards.map((c) => (
              <option key={`card-${c.id}`} value={`card:${c.id}`}>
                Cartão: {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Grouped List */}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500">Carregando lançamentos...</p>
        ) : groupedTransactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center dark:border-slate-700">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Nenhum lançamento em {formatMonthLabel(month)}
            </p>
            <button
              type="button"
              onClick={() => setTxModal({ open: true, item: null })}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Adicionar lançamento
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedTransactions.map(([dateKey, items]) => (
              <div
                key={dateKey}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <div className="bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-950/70 dark:text-slate-400">
                  {formatDate(dateKey)}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const isPaid = tx.status === 'paid';
                    const overdue = !isPaid && isOverdue(tx.date, 'open');
                    const relDate = formatRelativeFinancialDate(
                      tx.date,
                      isPaid ? (isIncome ? 'received' : 'paid') : 'due'
                    );
                    const CatIcon = getCategoryIcon(tx.category_icon);
                    return (
                      <div
                        key={tx.id}
                        onClick={() => setTxModal({ open: true, item: tx })}
                        className="flex cursor-pointer flex-col gap-2.5 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${tx.category_color || '#64748b'}22`,
                              color: tx.category_color || '#64748b',
                            }}
                          >
                            <CatIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={`truncate text-sm font-semibold ${
                                  isPaid ? '' : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {tx.description}
                              </p>
                              {tx.is_invoice_payment && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-600 dark:text-purple-300">
                                  <Receipt className="h-3 w-3" />
                                  Fatura
                                </span>
                              )}
                              {tx.task_id && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigateTickets?.();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
                                  title={tx.task_title || `Chamado #${tx.task_id}`}
                                >
                                  <Ticket className="h-3 w-3" />#{tx.task_id}
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              <span className={overdue ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                                {relDate}
                              </span>
                              {' • '}
                              {tx.category_name || (tx.is_invoice_payment ? 'Pagamento de fatura' : 'Sem categoria')}
                              {tx.account_name ? ` • Conta: ${tx.account_name}` : ''}
                              {tx.credit_card_name ? ` • Cartão: ${tx.credit_card_name}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              isIncome
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {maskCurrency(tx.amount, { signed: true, isIncome })}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStatus(tx);
                            }}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              isPaid
                                ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 hover:bg-emerald-500 hover:text-slate-950 dark:text-amber-300'
                            }`}
                          >
                            {isPaid ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Pago
                              </>
                            ) : (
                              <>
                                <Clock className="h-3.5 w-3.5" />
                                Pendente
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modals */}
      {txModal.open && (
        <TransactionModal
          item={txModal.item}
          defaultDate={month === getCurrentMonthString() ? getLocalDateString() : `${month}-01`}
          categories={financeCategories}
          accounts={accounts}
          creditCards={creditCards}
          onClose={() => setTxModal({ open: false, item: null })}
          onSaved={async () => {
            setTxModal({ open: false, item: null });
            await load();
            onFinanceChanged?.();
          }}
        />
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
    </div>
  );
}

function TransactionModal({
  item,
  defaultDate,
  categories,
  accounts,
  creditCards,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(item?.id);
  const [form, setForm] = useState({
    description: item?.description || '',
    amount: item?.amount !== undefined ? String(item.amount) : '',
    type: item?.type || 'expense',
    category_id: item?.category_id ? String(item.category_id) : '',
    date: item?.date ? String(item.date).slice(0, 10) : defaultDate,
    status: item?.status || 'pending',
    source: item?.credit_card_id
      ? `card:${item.credit_card_id}`
      : item?.account_id
      ? `acc:${item.account_id}`
      : accounts[0]
      ? `acc:${accounts[0].id}`
      : '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.description.trim() || form.amount === '' || Number(form.amount) < 0) {
      setError('Preencha descrição e valor válido.');
      return;
    }

    const payload = {
      description: form.description.trim(),
      amount: Number(form.amount),
      type: form.type,
      category_id: form.category_id ? Number(form.category_id) : null,
      date: form.date,
      status: form.status,
      account_id: form.source.startsWith('acc:') ? Number(form.source.slice(4)) : null,
      credit_card_id: form.source.startsWith('card:') ? Number(form.source.slice(5)) : null,
    };

    try {
      setSaving(true);
      if (isEdit) {
        await api.updateTransaction(item.id, payload);
      } else {
        await api.createTransaction(payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar lançamento.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm('Excluir este lançamento?')) return;
    try {
      await api.deleteTransaction(item.id);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao excluir.');
    }
  }

  return (
    <ModalShell title={isEdit ? 'Editar Lançamento' : 'Novo Lançamento'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, type: 'expense' }))}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              form.type === 'expense'
                ? 'bg-red-500 text-white'
                : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Despesa
          </button>
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, type: 'income' }))}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              form.type === 'income'
                ? 'bg-emerald-500 text-slate-950'
                : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Receita
          </button>
        </div>

        <input
          type="text"
          value={form.description}
          onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          placeholder="Descrição (ex.: Supermercado, Salário...)"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          autoFocus
        />

        <div className="grid grid-cols-2 gap-3">
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.amount}
            onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
            placeholder="Valor (R$)"
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <select
            value={form.category_id}
            onChange={(e) => setForm((p) => ({ ...p, category_id: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={form.status}
            onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="pending">Pendente</option>
            <option value="paid">Pago / Recebido</option>
          </select>
        </div>

        <select
          value={form.source}
          onChange={(e) => setForm((p) => ({ ...p, source: e.target.value }))}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">Sem conta/cartão vinculado</option>
          {accounts.map((a) => (
            <option key={`acc-${a.id}`} value={`acc:${a.id}`}>
              Conta: {a.name}
            </option>
          ))}
          {form.type === 'expense' &&
            creditCards.map((c) => (
              <option key={`card-${c.id}`} value={`card:${c.id}`}>
                Cartão: {c.name}
              </option>
            ))}
        </select>

        <div className="flex items-center justify-between pt-2">
          <div>
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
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
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder="Ex.: Nubank, Banco do Brasil, Carteira..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          autoFocus
        />
        <div className="grid grid-cols-2 gap-3">
          <select
            value={form.type}
            onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            {ACCOUNT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            value={form.initial_balance}
            onChange={(e) => setForm((p) => ({ ...p, initial_balance: e.target.value }))}
            placeholder="Saldo inicial (R$)"
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => setForm((p) => ({ ...p, color: swatch }))}
              className={`h-7 w-7 rounded-full ${
                form.color === swatch ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''
              }`}
              style={{ backgroundColor: swatch }}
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
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder="Ex.: Cartão Nubank, Itaú..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          autoFocus
        />
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Limite (R$)</label>
            <input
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
            <label className="mb-1 block text-[11px] text-slate-500">Fechamento</label>
            <input
              type="number"
              min="1"
              max="31"
              value={form.closing_day}
              onChange={(e) => setForm((p) => ({ ...p, closing_day: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Vencimento</label>
            <input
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
                form.color === swatch ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''
              }`}
              style={{ backgroundColor: swatch }}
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
