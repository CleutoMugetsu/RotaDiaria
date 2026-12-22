import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Ticket,
  CheckSquare,
  Wallet,
  Tags,
  ShoppingBag,
  Loader2,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import {
  PRIORITIES,
  STATUSES,
  TIME_LABEL_MAP,
  formatDate,
} from '../lib/constants';

const EMPTY_RESULTS = {
  tasks: [],
  routines: [],
  transactions: [],
  categories: [],
  future_purchases: [],
  total: 0,
};

export default function GlobalSearchModal({
  isOpen,
  onClose,
  onSelectTask,
  onSelectRoutine,
  onSelectTransaction,
  onSelectCategory,
  onSelectFuturePurchase,
}) {
  const { maskCurrency } = usePrivacy();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setResults(EMPTY_RESULTS);
    setError('');
    setActiveIndex(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(EMPTY_RESULTS);
      setLoading(false);
      setError('');
      setActiveIndex(0);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const timer = setTimeout(async () => {
      try {
        const data = await api.searchGlobal(trimmed, 8);
        if (!cancelled) {
          setResults(data || EMPTY_RESULTS);
          setActiveIndex(0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Erro ao pesquisar.');
          setResults(EMPTY_RESULTS);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query]);

  const flatItems = useMemo(() => {
    const list = [];
    results.tasks.forEach((item) => list.push({ group: 'task', item }));
    results.routines.forEach((item) => list.push({ group: 'routine', item }));
    results.transactions.forEach((item) => list.push({ group: 'transaction', item }));
    (results.future_purchases || []).forEach((item) =>
      list.push({ group: 'future_purchase', item })
    );
    results.categories.forEach((item) => list.push({ group: 'category', item }));
    return list;
  }, [results]);

  function activateEntry(entry) {
    if (!entry) return;
    onClose();
    if (entry.group === 'task') onSelectTask?.(entry.item);
    else if (entry.group === 'routine') onSelectRoutine?.(entry.item);
    else if (entry.group === 'transaction') onSelectTransaction?.(entry.item);
    else if (entry.group === 'future_purchase') onSelectFuturePurchase?.(entry.item);
    else if (entry.group === 'category') onSelectCategory?.(entry.item);
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (flatItems.length === 0) return;
        setActiveIndex((prev) => {
          const next = (prev + 1) % flatItems.length;
          itemRefs.current[next]?.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (flatItems.length === 0) return;
        setActiveIndex((prev) => {
          const next = (prev - 1 + flatItems.length) % flatItems.length;
          itemRefs.current[next]?.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }
      if (e.key === 'Enter' && flatItems[activeIndex]) {
        e.preventDefault();
        activateEntry(flatItems[activeIndex]);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, flatItems, activeIndex]);

  if (!isOpen) return null;

  let runningIndex = 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/70 p-4 pt-16 backdrop-blur-sm sm:pt-24"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca Global"
        className="flex max-h-[75vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          {loading ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-indigo-500" />
          ) : (
            <Search className="h-5 w-5 shrink-0 text-slate-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar chamados, rotinas, lançamentos ou categorias..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none dark:text-slate-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Limpar busca"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-2">
          {error && (
            <div className="m-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          {!query.trim() ? (
            <div className="px-4 py-12 text-center">
              <Search className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                Digite para pesquisar em todo o Rotina
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Chamados, rotinas diárias, lançamentos financeiros e categorias.
              </p>
            </div>
          ) : !loading && flatItems.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Nenhum resultado para &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Tente buscar por outro termo ou parte do título/descrição.
              </p>
            </div>
          ) : (
            <div className="space-y-3 p-1">
              {/* Tasks */}
              {results.tasks.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Ticket className="h-3.5 w-3.5 text-indigo-500" />
                    Chamados ({results.tasks.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.tasks.map((task) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      const prio = PRIORITIES[task.priority] || PRIORITIES[3];
                      const st = STATUSES[task.status] || STATUSES.open;
                      return (
                        <button
                          key={`task-${task.id}`}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateEntry({ group: 'task', item: task })}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            isActive
                              ? 'bg-indigo-600/15 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-slate-400">
                                #{task.id}
                              </span>
                              <span className="truncate text-sm font-semibold">{task.title}</span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {task.category} • {st.label}
                              {task.due_date ? ` • Prazo: ${formatDate(task.due_date)}` : ''}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${prio.badge}`}>
                            {prio.short}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Routines */}
              {results.routines.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                    Rotinas Diárias ({results.routines.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.routines.map((rt) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`routine-${rt.id}`}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateEntry({ group: 'routine', item: rt })}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            isActive
                              ? 'bg-indigo-600/15 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{rt.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {rt.category} • {TIME_LABEL_MAP[rt.time_of_day] || rt.time_of_day}
                            </p>
                          </div>
                          {!rt.active && (
                            <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              Inativa
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Transactions */}
              {results.transactions.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Wallet className="h-3.5 w-3.5 text-amber-500" />
                    Lançamentos ({results.transactions.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.transactions.map((tx) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      const isIncome = tx.type === 'income';
                      const isTransfer = tx.type === 'transfer';
                      const valColor = isTransfer
                        ? 'text-sky-600 dark:text-sky-400'
                        : isIncome
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400';
                      return (
                        <button
                          key={`tx-${tx.id}`}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateEntry({ group: 'transaction', item: tx })}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            isActive
                              ? 'bg-indigo-600/15 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{tx.description}</p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDate(tx.date)}
                              {tx.category_name ? ` • ${tx.category_name}` : ''}
                              {tx.credit_card_name
                                ? ` • Cartão: ${tx.credit_card_name}`
                                : tx.account_name
                                ? ` • Conta: ${tx.account_name}`
                                : ''}
                            </p>
                          </div>
                          <span className={`shrink-0 text-xs font-bold tabular-nums ${valColor}`}>
                            {isTransfer
                              ? maskCurrency(tx.amount)
                              : maskCurrency(tx.amount, { signed: true, isIncome })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Future Purchases */}
              {(results.future_purchases || []).length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <ShoppingBag className="h-3.5 w-3.5 text-pink-500" />
                    Compras Futuras ({results.future_purchases.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.future_purchases.map((fp) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`fp-${fp.id}`}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateEntry({ group: 'future_purchase', item: fp })}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            isActive
                              ? 'bg-indigo-600/15 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{fp.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {fp.category_name || 'Sem categoria'} •{' '}
                              {fp.status === 'purchased' ? 'Já finalizada' : 'Planejada'}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-bold tabular-nums text-pink-600 dark:text-pink-400">
                            {maskCurrency(fp.estimated_price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Categories */}
              {results.categories.length > 0 && (
                <div>
                  <p className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Tags className="h-3.5 w-3.5 text-purple-500" />
                    Categorias ({results.categories.length})
                  </p>
                  <div className="space-y-0.5">
                    {results.categories.map((cat) => {
                      const idx = runningIndex++;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={`cat-${cat.id}`}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateEntry({ group: 'category', item: cat })}
                          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                            isActive
                              ? 'bg-indigo-600/15 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: cat.color || '#64748b' }}
                          />
                          <span className="truncate text-sm font-semibold">{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <ArrowUp className="h-3 w-3" />
              <ArrowDown className="h-3 w-3" />
              Navegar
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3" />
              Abrir
            </span>
          </div>
          <span>Esc para fechar</span>
        </div>
      </div>
    </div>
  );
}
