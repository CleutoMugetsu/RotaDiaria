import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowLeftRight,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import CashFlowTable from '../components/CashFlowTable';
import TransactionModal from '../components/TransactionModal';
import OfxImportModal from '../components/OfxImportModal';
import {
  formatMonthLabel,
  getCurrentMonthString,
  getLocalDateString,
  shiftMonth,
} from '../lib/constants';

export default function TransactionsPage({
  categories,
  accounts,
  creditCards,
  refreshKey,
  focusTarget = null,
  onFinanceChanged,
  onNavigateTickets,
}) {
  const [month, setMonth] = useState(getCurrentMonthString());
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({
    search: '',
    type: '',
    status: '',
    condition: '',
    source: '',
  });

  const [txModal, setTxModal] = useState({ open: false, item: null, defaultType: 'expense' });
  const [ofxModalOpen, setOfxModalOpen] = useState(false);

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  useEffect(() => {
    if (!focusTarget?.nonce) return;
    if (focusTarget.month && /^\d{4}-\d{2}$/.test(focusTarget.month)) {
      setMonth(focusTarget.month);
    }
    setFilters({
      search: focusTarget.search ?? '',
      type: '',
      status: '',
      condition: '',
      source: '',
    });
  }, [focusTarget]);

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

      const txRes = await api.getTransactions(params);
      setTransactions(txRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar lançamentos.');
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
          <h1 className="text-2xl font-bold tracking-tight">Lançamentos</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Fluxo de caixa detalhado com ações em lote, filtros, CSV e importação OFX.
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
