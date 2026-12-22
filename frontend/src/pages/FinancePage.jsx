import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Landmark,
  CreditCard,
  TrendingUp,
  TrendingDown,
  ArrowLeftRight,
  Wallet,
  Scale,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  Receipt,
  EyeOff,
  BarChart3,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CardInvoiceModal from '../components/CardInvoiceModal';
import CashFlowTable from '../components/CashFlowTable';
import TransactionModal from '../components/TransactionModal';
import FinanceAnalyticsPanel, { DeltaBadge } from '../components/FinanceAnalyticsPanel';
import OfxImportModal from '../components/OfxImportModal';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLOR_SWATCHES,
  buildInvoiceDueDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCurrentMonthString,
  getLocalDateString,
  shiftMonth,
} from '../lib/constants';

export default function FinancePage({
  categories,
  accounts,
  creditCards,
  refreshKey,
  focusTarget = null,
  onFinanceChanged,
  onNavigateTickets,
}) {
  const { maskCurrency } = usePrivacy();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [summary, setSummary] = useState(null);
  const [cardsForMonth, setCardsForMonth] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [budgetsData, setBudgetsData] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'analytics'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters passed to CashFlowTable and backend query
  const [filters, setFilters] = useState({
    search: '',
    type: '',
    status: '',
    condition: '',
    source: '', // 'acc:id' | 'card:id'
  });

  useEffect(() => {
    if (!focusTarget?.nonce) return;
    if (focusTarget.month && /^\d{4}-\d{2}$/.test(focusTarget.month)) {
      setMonth(focusTarget.month);
    }
    setActiveTab('overview');
    setFilters((prev) => ({
      ...prev,
      search: focusTarget.search ?? '',
      type: '',
      status: '',
      condition: '',
      source: '',
    }));
  }, [focusTarget]);

  // Modals
  const [txModal, setTxModal] = useState({ open: false, item: null, defaultType: 'expense' });
  const [accountModal, setAccountModal] = useState({ open: false, item: null });
  const [cardModal, setCardModal] = useState({ open: false, item: null });
  const [invoiceModalCard, setInvoiceModalCard] = useState(null);
  const [ofxModalOpen, setOfxModalOpen] = useState(false);

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  const load = useCallback(async () => {
    try {
      setError('');
      const params = { month };
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.type) params.type = filters.type;
      if (filters.status) params.status = filters.status;
      if (filters.condition) params.condition = filters.condition;
      if (filters.source.startsWith('acc:')) params.account_id = filters.source.slice(4);
      if (filters.source.startsWith('card:')) params.credit_card_id = filters.source.slice(5);

      const [sumRes, cardsRes, txRes, budRes, anaRes] = await Promise.all([
        api.getTransactionsSummary(month),
        api.getCreditCards(month),
        api.getTransactions(params),
        api.getBudgets(month),
        api.getFinanceAnalytics(month),
      ]);
      setSummary(sumRes);
      setCardsForMonth(cardsRes || []);
      setTransactions(txRes || []);
      setBudgetsData(budRes || null);
      setAnalyticsData(anaRes || null);
    } catch (err) {
      setError(err.message || 'Erro ao carregar dados financeiros.');
    } finally {
      setLoading(false);
    }
  }, [month, filters]);

  useEffect(() => {
    const t = setTimeout(load, 100);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  function openNewTransaction(defaultType) {
    setTxModal({ open: true, item: null, defaultType });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Contas, cartões de crédito, transferências e fluxo de caixa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month selector */}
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

          {/* Quick action buttons */}
          <button
            type="button"
            onClick={() => openNewTransaction('income')}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            Nova Receita
          </button>
          <button
            type="button"
            onClick={() => openNewTransaction('expense')}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500 sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            Nova Despesa
          </button>
          <button
            type="button"
            onClick={() => openNewTransaction('transfer')}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/25 dark:text-sky-300 sm:flex-none"
          >
            <ArrowLeftRight className="h-4 w-4" />
            Transferência
          </button>
          <button
            type="button"
            onClick={() => setOfxModalOpen(true)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300 sm:flex-none"
          >
            <Upload className="h-4 w-4" />
            Importar OFX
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
          {analyticsData?.kpi_comparison?.income && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.income.delta_percent} />
            </div>
          )}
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
          {analyticsData?.kpi_comparison?.expense && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.expense.delta_percent} invert />
            </div>
          )}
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
          {analyticsData?.kpi_comparison?.projected && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.projected.delta_percent} />
            </div>
          )}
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
          {analyticsData?.kpi_comparison?.balance && (
            <div className="mt-2">
              <DeltaBadge
                delta={analyticsData.kpi_comparison.balance.delta_percent}
                suffix="bal. real."
              />
            </div>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'overview'
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25'
              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          Contas &amp; Fluxo
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'analytics'
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25'
              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Análises &amp; Orçamentos
          {((budgetsData?.totals?.exceeded_count || 0) + (budgetsData?.totals?.warning_count || 0)) > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                (budgetsData?.totals?.exceeded_count || 0) > 0
                  ? 'bg-red-500 text-white'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              {(budgetsData?.totals?.exceeded_count || 0) + (budgetsData?.totals?.warning_count || 0)}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'analytics' ? (
        <FinanceAnalyticsPanel
          month={month}
          categories={financeCategories}
          budgetsData={budgetsData}
          analytics={analyticsData}
          loading={loading}
          onChanged={async () => {
            await load();
            onFinanceChanged?.();
          }}
          onError={(msg) => setError(msg)}
        />
      ) : (
        <>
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
                      {isPaid
                        ? 'Ver Fatura'
                        : card.current_invoice > 0
                        ? 'Ver / Pagar Fatura'
                        : 'Ver Fatura'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Cash Flow Table */}
      <CashFlowTable
        month={month}
        transactions={transactions}
        loading={loading}
        accounts={accounts}
        creditCards={creditCards}
        filters={filters}
        onFiltersChange={setFilters}
        onEdit={(item) => setTxModal({ open: true, item, defaultType: item.type })}
        onAddNew={(defaultType) => openNewTransaction(defaultType || 'expense')}
        onChanged={async () => {
          await load();
          onFinanceChanged?.();
        }}
        onError={(msg) => setError(msg)}
        onNavigateTickets={onNavigateTickets}
      />
        </>
      )}

      {/* Modals */}
      {txModal.open && (
        <TransactionModal
          item={txModal.item}
          defaultType={txModal.defaultType}
          defaultDate={month === getCurrentMonthString() ? getLocalDateString() : `${month}-01`}
          categories={financeCategories}
          accounts={accounts}
          creditCards={creditCards}
          onClose={() => setTxModal({ open: false, item: null, defaultType: 'expense' })}
          onSaved={async () => {
            setTxModal({ open: false, item: null, defaultType: 'expense' });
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

      {ofxModalOpen && (
        <OfxImportModal
          accounts={accounts}
          creditCards={creditCards}
          categories={financeCategories}
          onClose={() => setOfxModalOpen(false)}
          onImported={async () => {
            setOfxModalOpen(false);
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
