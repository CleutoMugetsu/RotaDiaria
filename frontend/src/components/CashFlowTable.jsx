import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  CreditCard,
  Download,
  Filter,
  Layers,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Search,
  Settings2,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import { DeleteScopeModal } from './TransactionModal';
import {
  CONDITION_LABELS,
  PAYMENT_METHOD_LABELS,
  formatDateGroupHeader,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCategoryIcon,
  getInitials,
  isOverdue,
} from '../lib/constants';

const COLS_STORAGE_KEY = 'rotina-cashflow-cols';
const PAGE_SIZE_OPTIONS = [5, 10, 20, 30, 40, 50, 100];

const DEFAULT_VISIBLE_COLS = {
  type: true,
  condition: true,
  payment_method: true,
  category: true,
  source: true,
  status: true,
};

const TOGGLEABLE_COLUMNS = [
  { key: 'type', label: 'Transação' },
  { key: 'condition', label: 'Condição' },
  { key: 'payment_method', label: 'Forma de Pagamento' },
  { key: 'category', label: 'Categoria' },
  { key: 'source', label: 'Conta / Cartão' },
  { key: 'status', label: 'Status / Ações' },
];

function loadVisibleCols() {
  try {
    const raw = localStorage.getItem(COLS_STORAGE_KEY);
    if (!raw) return DEFAULT_VISIBLE_COLS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_VISIBLE_COLS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return DEFAULT_VISIBLE_COLS;
  }
}

export default function CashFlowTable({
  month,
  transactions,
  loading,
  accounts,
  creditCards,
  filters,
  onFiltersChange,
  toolbarLeftSlot = null,
  onEdit,
  onAddNew,
  onChanged,
  onError,
  onNavigateTickets,
}) {
  const { maskCurrency } = usePrivacy();
  const [visibleCols, setVisibleCols] = useState(loadVisibleCols);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(() =>
    Boolean(filters.type || filters.status || filters.condition || filters.source)
  );
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [batchBusy, setBatchBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const colMenuRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(visibleCols));
    } catch {
      // ignore storage errors
    }
  }, [visibleCols]);

  // Close column popover on click outside
  useEffect(() => {
    if (!colMenuOpen) return undefined;
    function handleOutside(e) {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target)) {
        setColMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [colMenuOpen]);

  // Reset pagination & selection when filters or month change
  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [
    month,
    filters.search,
    filters.type,
    filters.status,
    filters.condition,
    filters.source,
  ]);

  // Remove any stale selected IDs that are no longer in transactions
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const existing = new Set(transactions.map((t) => t.id));
      let changed = false;
      const next = new Set();
      prev.forEach((id) => {
        if (existing.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [transactions]);

  const totalPages = Math.max(1, Math.ceil(transactions.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return transactions.slice(start, start + pageSize);
  }, [transactions, safePage, pageSize]);

  const selectedTotal = useMemo(() => {
    if (selectedIds.size === 0) return 0;
    return transactions.reduce((sum, tx) => {
      if (!selectedIds.has(tx.id)) return sum;
      return sum + (Number(tx.amount) || 0);
    }, 0);
  }, [transactions, selectedIds]);

  const groupedPageRows = useMemo(() => {
    const map = new Map();
    pageRows.forEach((tx) => {
      const key = String(tx.date).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(tx);
    });
    return Array.from(map.entries());
  }, [pageRows]);

  const allPageSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedIds.has(row.id));
  const somePageSelected = pageRows.some((row) => selectedIds.has(row.id));

  // Build active CSV query matching the exact active filters
  const csvUrl = useMemo(() => {
    const params = { month };
    if (filters.search.trim()) params.search = filters.search.trim();
    if (filters.type) params.type = filters.type;
    if (filters.status) params.status = filters.status;
    if (filters.condition) params.condition = filters.condition;
    if (filters.source.startsWith('acc:')) params.account_id = filters.source.slice(4);
    if (filters.source.startsWith('card:')) params.credit_card_id = filters.source.slice(5);
    return api.getTransactionsCsvUrl(params);
  }, [month, filters]);

  const activeColumnCount =
    3 + // checkbox + description + amount (always visible)
    Object.values(visibleCols).filter(Boolean).length;

  function toggleCol(key) {
    setVisibleCols((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleRow(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllPage() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageRows.forEach((row) => next.delete(row.id));
      } else {
        pageRows.forEach((row) => next.add(row.id));
      }
      return next;
    });
  }

  async function handleToggleStatus(tx) {
    try {
      await api.toggleTransactionStatus(tx.id);
      await onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Erro ao atualizar lançamento.');
    }
  }

  async function handleBatchStatus(status) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      setBatchBusy(true);
      await api.batchUpdateTransactionStatus(ids, status);
      setSelectedIds(new Set());
      await onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Erro ao atualizar lançamentos em lote.');
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleBatchDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(`Excluir ${ids.length} lançamento(s) selecionado(s)?`)) return;
    try {
      setBatchBusy(true);
      await api.batchDeleteTransactions(ids);
      setSelectedIds(new Set());
      await onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Erro ao excluir lançamentos selecionados.');
    } finally {
      setBatchBusy(false);
    }
  }

  function handleRequestDelete(tx) {
    if (tx.installment_group_id || tx.recurrence_group_id) {
      setDeleteTarget(tx);
      return;
    }
    if (window.confirm(`Excluir "${tx.description}"?`)) {
      executeDelete(tx, 'single');
    }
  }

  async function executeDelete(tx, scope = 'single') {
    try {
      setDeleting(true);
      await api.deleteTransaction(tx.id, scope);
      setDeleteTarget(null);
      await onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Erro ao excluir lançamento.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function renderTypeBadge(tx) {
    if (tx.type === 'income') {
      return (
        <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          Receita
        </span>
      );
    }
    if (tx.type === 'transfer') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
          <ArrowLeftRight className="h-3 w-3" />
          Transferência
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
        Despesa
      </span>
    );
  }

  function renderConditionCell(tx) {
    const cond = tx.condition || 'spot';
    const Icon = cond === 'installment' ? Layers : cond === 'recurring' ? Repeat : Banknote;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <Icon className="h-3.5 w-3.5 text-slate-400" />
        {CONDITION_LABELS[cond] || 'À vista'}
      </span>
    );
  }

  function renderInstallmentBadge(tx) {
    if (!tx.installment_number || !tx.installment_total) return null;
    const isLast = Number(tx.installment_number) === Number(tx.installment_total);
    return (
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          isLast
            ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300'
            : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
        }`}
        title={isLast ? 'Última parcela!' : 'Parcela do lançamento'}
      >
        {tx.installment_number} de {tx.installment_total}
        {isLast ? ' 🎉' : ''}
      </span>
    );
  }

  function renderSourceBadge(tx) {
    if (tx.type === 'transfer') {
      return (
        <span className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-lg bg-sky-500/10 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300">
          <span className="truncate">{tx.account_name || 'Origem'}</span>
          <ArrowLeftRight className="h-3 w-3 shrink-0" />
          <span className="truncate">{tx.transfer_account_name || 'Destino'}</span>
        </span>
      );
    }
    if (tx.credit_card_name) {
      return (
        <span
          className="inline-flex max-w-[170px] items-center gap-1.5 truncate rounded-lg px-2 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: `${tx.credit_card_color || '#a855f7'}1a`,
            color: tx.credit_card_color || '#a855f7',
          }}
        >
          <CreditCard className="h-3 w-3 shrink-0" />
          <span className="truncate">{tx.credit_card_name}</span>
        </span>
      );
    }
    if (tx.account_name) {
      return (
        <span
          className="inline-flex max-w-[170px] items-center gap-1.5 truncate rounded-lg px-2 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: `${tx.account_color || '#3b82f6'}1a`,
            color: tx.account_color || '#3b82f6',
          }}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: tx.account_color || '#3b82f6' }}
          />
          <span className="truncate">{tx.account_name}</span>
        </span>
      );
    }
    return <span className="text-xs text-slate-400">—</span>;
  }

  function renderCategoryCell(tx) {
    if (tx.type === 'transfer') {
      return <span className="text-xs text-slate-400">Transferência</span>;
    }
    if (tx.is_invoice_payment && !tx.category_name) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500/15 px-2 py-1 text-[11px] font-medium text-purple-700 dark:text-purple-300">
          <Receipt className="h-3 w-3" />
          Fatura
        </span>
      );
    }
    if (!tx.category_name) {
      return <span className="text-xs text-slate-400">Sem categoria</span>;
    }
    const CatIcon = getCategoryIcon(tx.category_icon);
    const color = tx.category_color || '#64748b';
    return (
      <span
        className="inline-flex max-w-[160px] items-center gap-1.5 truncate rounded-lg px-2 py-1 text-[11px] font-medium"
        style={{
          backgroundColor: `${color}1f`,
          color,
        }}
      >
        <CatIcon className="h-3 w-3 shrink-0" />
        <span className="truncate">{tx.category_name}</span>
      </span>
    );
  }

  function renderAmount(tx) {
    const isIncome = tx.type === 'income';
    const isTransfer = tx.type === 'transfer';
    const colorClass = isTransfer
      ? 'text-sky-600 dark:text-sky-400'
      : isIncome
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400';

    return (
      <span className={`whitespace-nowrap text-sm font-bold tabular-nums ${colorClass}`}>
        {isTransfer
          ? maskCurrency(tx.amount)
          : maskCurrency(tx.amount, { signed: true, isIncome })}
      </span>
    );
  }

  // Auto-open filters panel if navigated with pre-applied filter (e.g. account statement or KPI shortcut)
  useEffect(() => {
    if (filters.type || filters.status || filters.condition || filters.source) {
      setFiltersOpen(true);
    }
  }, [filters.type, filters.status, filters.condition, filters.source]);

  const activeFiltersCount = [
    filters.type,
    filters.status,
    filters.condition,
    filters.source,
  ].filter(Boolean).length;

  const activeFilterChips = [];
  if (filters.type) {
    const typeLabel =
      filters.type === 'income'
        ? 'Receitas'
        : filters.type === 'expense'
        ? 'Despesas'
        : 'Transferências';
    activeFilterChips.push({
      key: 'type',
      label: `Tipo: ${typeLabel}`,
      onRemove: () => onFiltersChange({ ...filters, type: '' }),
    });
  }
  if (filters.status) {
    activeFilterChips.push({
      key: 'status',
      label: `Status: ${filters.status === 'paid' ? 'Pago' : 'Pendente'}`,
      onRemove: () => onFiltersChange({ ...filters, status: '' }),
    });
  }
  if (filters.condition) {
    activeFilterChips.push({
      key: 'condition',
      label: `Condição: ${CONDITION_LABELS[filters.condition] || filters.condition}`,
      onRemove: () => onFiltersChange({ ...filters, condition: '' }),
    });
  }
  if (filters.source) {
    let sourceLabel = filters.source;
    if (filters.source.startsWith('acc:')) {
      const found = accounts.find((a) => String(a.id) === filters.source.slice(4));
      sourceLabel = found ? found.name : `Conta #${filters.source.slice(4)}`;
    } else if (filters.source.startsWith('card:')) {
      const found = creditCards.find((c) => String(c.id) === filters.source.slice(5));
      sourceLabel = found ? found.name : `Cartão #${filters.source.slice(5)}`;
    }
    activeFilterChips.push({
      key: 'source',
      label: `Conta/Cartão: ${sourceLabel}`,
      onRemove: () => onFiltersChange({ ...filters, source: '' }),
    });
  }

  return (
    <div className="space-y-4">
      {/* Unified ContaSilva Top Toolbar */}
      {toolbarLeftSlot && (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {toolbarLeftSlot}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
                placeholder="Buscar"
                aria-label="Buscar lançamentos"
                className="w-full rounded-xl border border-dashed border-slate-300 bg-white py-2 pl-8 pr-8 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
              />
              {filters.search && (
                <button
                  type="button"
                  onClick={() => onFiltersChange({ ...filters, search: '' })}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                filtersOpen || activeFiltersCount > 0
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              Filtros
              {activeFiltersCount > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            <a
              href={csvUrl}
              download={`rotina-lancamentos-${month}.csv`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar
            </a>

            {/* Column Visibility Gear */}
            <div className="relative" ref={colMenuRef}>
              <button
                type="button"
                onClick={() => setColMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                aria-expanded={colMenuOpen}
                aria-haspopup="menu"
                title="Exibir ou ocultar colunas"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Colunas
              </button>

              {colMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Colunas visíveis
                  </p>
                  <div className="space-y-0.5">
                    {TOGGLEABLE_COLUMNS.map((col) => (
                      <label
                        key={col.key}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(visibleCols[col.key])}
                          onChange={() => toggleCol(col.key)}
                          className="h-3.5 w-3.5 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>{col.label}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setVisibleCols(DEFAULT_VISIBLE_COLS)}
                      className="w-full rounded-lg px-2 py-1 text-center text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
                    >
                      Restaurar padrão
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Legacy internal header only when toolbarLeftSlot is not used */}
        {!toolbarLeftSlot && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                Fluxo de Caixa ({transactions.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Agrupado por data • clique em um lançamento para editar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative" ref={colMenuRef}>
                <button
                  type="button"
                  onClick={() => setColMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                  aria-expanded={colMenuOpen}
                  aria-haspopup="menu"
                  title="Exibir ou ocultar colunas"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Colunas
                </button>

                {colMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                  >
                    <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Colunas visíveis
                    </p>
                    <div className="space-y-0.5">
                      {TOGGLEABLE_COLUMNS.map((col) => (
                        <label
                          key={col.key}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(visibleCols[col.key])}
                            onChange={() => toggleCol(col.key)}
                            className="h-3.5 w-3.5 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>{col.label}</span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setVisibleCols(DEFAULT_VISIBLE_COLS)}
                        className="w-full rounded-lg px-2 py-1 text-center text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
                      >
                        Restaurar padrão
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <a
                href={csvUrl}
                download={`rotina-lancamentos-${month}.csv`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </a>
            </div>
          </div>
        )}

        {/* Expandable Filters */}
        {(!toolbarLeftSlot || filtersOpen) && (
          <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${toolbarLeftSlot ? 'lg:grid-cols-4' : 'lg:grid-cols-5'}`}>
            {!toolbarLeftSlot && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={filters.search}
                  onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
                  placeholder="Buscar lançamento..."
                  aria-label="Buscar lançamento"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            <select
              value={filters.type}
              onChange={(e) => onFiltersChange({ ...filters, type: e.target.value })}
              aria-label="Filtrar por tipo"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Todos os tipos</option>
              <option value="income">Receitas</option>
              <option value="expense">Despesas</option>
              <option value="transfer">Transferências</option>
            </select>

            <select
              value={filters.status}
              onChange={(e) => onFiltersChange({ ...filters, status: e.target.value })}
              aria-label="Filtrar por status"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Pagos e Pendentes</option>
              <option value="pending">Pendentes</option>
              <option value="paid">Pagos / Recebidos</option>
            </select>

            <select
              value={filters.condition}
              onChange={(e) => onFiltersChange({ ...filters, condition: e.target.value })}
              aria-label="Filtrar por condição"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Todas condições</option>
              <option value="spot">À vista</option>
              <option value="installment">Parcelado</option>
              <option value="recurring">Recorrente</option>
            </select>

            <select
              value={filters.source}
              onChange={(e) => onFiltersChange({ ...filters, source: e.target.value })}
              aria-label="Filtrar por conta ou cartão"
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
        )}

      {/* Active Filter Chips (1:1 transactions-filters.tsx) */}
      {activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilterChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 py-1 pl-2.5 pr-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remover filtro ${chip.label}`}
                className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() =>
              onFiltersChange({ search: filters.search, type: '', status: '', condition: '', source: '' })
            }
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Limpar filtros
          </button>
        </div>
      )}

      {/* Contextual Batch Action Bar (1:1 transactions-bulk-bar.tsx) */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-300/60 bg-indigo-50/70 px-4 py-2.5 dark:border-indigo-800/70 dark:bg-indigo-950/40">
          <div className="flex flex-col text-xs text-slate-600 dark:text-slate-300 sm:flex-row sm:items-center sm:gap-2">
            <span className="font-semibold text-indigo-800 dark:text-indigo-200">
              {selectedIds.size}{' '}
              {selectedIds.size === 1 ? 'item selecionado' : 'itens selecionados'}
            </span>
            <span className="hidden sm:inline" aria-hidden>
              -
            </span>
            <span>
              Total:{' '}
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {maskCurrency(selectedTotal)}
              </span>
            </span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => handleBatchStatus('paid')}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Marcar como Pago
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => handleBatchStatus('pending')}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <Clock className="h-3.5 w-3.5" />
              Marcar como Pendente
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={handleBatchDelete}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remover selecionados
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => setSelectedIds(new Set())}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Limpar
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Carregando lançamentos...</p>
      ) : groupedPageRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center dark:border-slate-700">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Nenhum lançamento em {formatMonthLabel(month)}
          </p>
          <button
            type="button"
            onClick={() => onAddNew?.('expense')}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Adicionar lançamento
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 md:block">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = !allPageSelected && somePageSelected;
                      }}
                      onChange={toggleSelectAllPage}
                      aria-label="Selecionar todos da página"
                      className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                    />
                  </th>
                  <th className="px-3 py-2.5">Estabelecimento / Descrição</th>
                  {visibleCols.type && <th className="px-3 py-2.5">Transação</th>}
                  <th className="px-3 py-2.5 text-right">Valor</th>
                  {visibleCols.condition && <th className="px-3 py-2.5">Condição</th>}
                  {visibleCols.payment_method && <th className="px-3 py-2.5">Forma Pag.</th>}
                  {visibleCols.category && <th className="px-3 py-2.5">Categoria</th>}
                  {visibleCols.source && <th className="px-3 py-2.5">Conta / Cartão</th>}
                  {visibleCols.status && <th className="px-3 py-2.5 text-right">Status / Ações</th>}
                </tr>
              </thead>

              {groupedPageRows.map(([dateKey, items]) => (
                <tbody key={dateKey} className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {/* Date group header */}
                  <tr className="bg-slate-50/90 dark:bg-slate-950/90">
                    <td
                      colSpan={activeColumnCount}
                      className="border-y border-slate-200 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400"
                    >
                      {formatDateGroupHeader(dateKey)}
                      <span className="ml-2 font-normal opacity-75">
                        ({items.length})
                      </span>
                    </td>
                  </tr>

                  {items.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const isPaid = tx.status === 'paid';
                    const isSelected = selectedIds.has(tx.id);
                    const overdue = !isPaid && isOverdue(tx.date, 'open');
                    const relDate = formatRelativeFinancialDate(
                      tx.date,
                      isPaid ? (isIncome ? 'received' : 'paid') : 'due'
                    );
                    const avatarColor =
                      tx.type === 'transfer'
                        ? '#0ea5e9'
                        : tx.category_color || (isIncome ? '#10b981' : '#6366f1');

                    return (
                      <tr
                        key={tx.id}
                        onClick={() => onEdit?.(tx)}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? 'bg-indigo-50/80 dark:bg-indigo-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/45'
                        }`}
                      >
                        {/* Checkbox */}
                        <td
                          className="px-3 py-2.5 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRow(tx.id)}
                            aria-label={`Selecionar ${tx.description}`}
                            className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>

                        {/* Description + Initials + Badges */}
                        <td className="px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: `${avatarColor}22`,
                                color: avatarColor,
                              }}
                            >
                              {getInitials(tx.description)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {tx.description}
                                </span>
                                {renderInstallmentBadge(tx)}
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
                                    className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300"
                                    title={tx.task_title || `Chamado #${tx.task_id}`}
                                  >
                                    <Ticket className="h-3 w-3" />#{tx.task_id}
                                  </button>
                                )}
                              </div>
                              <p
                                className={`text-[11px] ${
                                  overdue
                                    ? 'font-semibold text-red-600 dark:text-red-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {relDate}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Type pill */}
                        {visibleCols.type && (
                          <td className="whitespace-nowrap px-3 py-2.5">{renderTypeBadge(tx)}</td>
                        )}

                        {/* Amount */}
                        <td className="px-3 py-2.5 text-right">{renderAmount(tx)}</td>

                        {/* Condition */}
                        {visibleCols.condition && (
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {renderConditionCell(tx)}
                          </td>
                        )}

                        {/* Payment method */}
                        {visibleCols.payment_method && (
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                            {PAYMENT_METHOD_LABELS[tx.payment_method] || '—'}
                          </td>
                        )}

                        {/* Category */}
                        {visibleCols.category && (
                          <td className="px-3 py-2.5">{renderCategoryCell(tx)}</td>
                        )}

                        {/* Account / Card */}
                        {visibleCols.source && (
                          <td className="px-3 py-2.5">{renderSourceBadge(tx)}</td>
                        )}

                        {/* Status / Actions */}
                        {visibleCols.status && (
                          <td
                            className="whitespace-nowrap px-3 py-2.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(tx)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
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
                              <button
                                type="button"
                                onClick={() => onEdit?.(tx)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                title="Editar"
                                aria-label={`Editar ${tx.description}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequestDelete(tx)}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                                title="Excluir"
                                aria-label={`Excluir ${tx.description}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-4 md:hidden">
            {groupedPageRows.map(([dateKey, items]) => (
              <div
                key={dateKey}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
              >
                <div className="bg-slate-50 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-950/80 dark:text-slate-400">
                  {formatDateGroupHeader(dateKey)} ({items.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((tx) => {
                    const isIncome = tx.type === 'income';
                    const isPaid = tx.status === 'paid';
                    const isSelected = selectedIds.has(tx.id);
                    const overdue = !isPaid && isOverdue(tx.date, 'open');
                    const relDate = formatRelativeFinancialDate(
                      tx.date,
                      isPaid ? (isIncome ? 'received' : 'paid') : 'due'
                    );
                    const avatarColor =
                      tx.type === 'transfer'
                        ? '#0ea5e9'
                        : tx.category_color || (isIncome ? '#10b981' : '#6366f1');

                    return (
                      <div
                        key={tx.id}
                        onClick={() => onEdit?.(tx)}
                        className={`space-y-2.5 px-3.5 py-3 transition ${
                          isSelected
                            ? 'bg-indigo-50/80 dark:bg-indigo-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleRow(tx.id)}
                              aria-label={`Selecionar ${tx.description}`}
                              className="mt-2 h-4 w-4 shrink-0 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                              style={{
                                backgroundColor: `${avatarColor}22`,
                                color: avatarColor,
                              }}
                            >
                              {getInitials(tx.description)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-sm font-semibold">{tx.description}</p>
                                {renderInstallmentBadge(tx)}
                              </div>
                              <p
                                className={`text-[11px] ${
                                  overdue
                                    ? 'font-semibold text-red-600 dark:text-red-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {relDate}
                              </p>
                            </div>
                          </div>
                          {renderAmount(tx)}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pl-6">
                          {visibleCols.type && renderTypeBadge(tx)}
                          {visibleCols.condition && renderConditionCell(tx)}
                          {visibleCols.payment_method && tx.payment_method && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {PAYMENT_METHOD_LABELS[tx.payment_method]}
                            </span>
                          )}
                          {visibleCols.category && renderCategoryCell(tx)}
                          {visibleCols.source && renderSourceBadge(tx)}
                        </div>

                        {visibleCols.status && (
                          <div
                            className="flex items-center justify-end gap-2 pl-6"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(tx)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                isPaid
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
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
                            <button
                              type="button"
                              onClick={() => handleRequestDelete(tx)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                              aria-label={`Excluir ${tx.description}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Footer (1:1 transactions-pagination.tsx) */}
          <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {transactions.length} lançamentos
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Linhas por página"
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt} linhas
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500 dark:text-slate-400">
                Página {safePage} de {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage(1)}
                  aria-label="Primeira página"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Página anterior"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Próxima página"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(totalPages)}
                  aria-label="Última página"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {deleteTarget && (
        <DeleteScopeModal
          item={deleteTarget}
          busy={deleting}
          onClose={() => setDeleteTarget(null)}
          onConfirm={(scope) => executeDelete(deleteTarget, scope)}
        />
      )}
    </section>
    </div>
  );
}
