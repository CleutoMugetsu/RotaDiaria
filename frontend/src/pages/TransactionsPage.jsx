import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  ArrowLeftRight,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import CashFlowTable from '../components/CashFlowTable';
import TransactionModal from '../components/TransactionModal';
import OfxImportModal from '../components/OfxImportModal';
import { Button, MonthNavigationCard } from '../components/ui/Primitives';
import {
  getCurrentMonthString,
  getLocalDateString,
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
      type: focusTarget.type ?? '',
      status: '',
      condition: '',
      source: focusTarget.source ?? '',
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

  const toolbarLeftSlot = (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
      <Button
        onClick={() => openNewTransaction('income')}
        className="w-full bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500 sm:w-auto"
      >
        <Plus className="h-4 w-4" />
        Nova Receita
      </Button>
      <Button
        onClick={() => openNewTransaction('expense')}
        className="w-full bg-red-600 text-xs font-semibold text-white hover:bg-red-500 sm:w-auto"
      >
        <Plus className="h-4 w-4" />
        Nova Despesa
      </Button>
      <Button
        variant="outline"
        onClick={() => openNewTransaction('transfer')}
        className="w-full border-sky-500/40 bg-sky-500/15 text-xs font-semibold text-sky-700 hover:bg-sky-500/25 dark:text-sky-300 sm:w-auto"
      >
        <ArrowLeftRight className="h-4 w-4" />
        Transferência
      </Button>
      <Button
        variant="outline"
        onClick={() => setOfxModalOpen(true)}
        className="w-full text-xs font-semibold sm:w-auto"
        title="Importar extrato OFX"
      >
        <Upload className="h-4 w-4" />
        Importar OFX
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <MonthNavigationCard month={month} onChange={setMonth} />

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
        toolbarLeftSlot={toolbarLeftSlot}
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
