import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CheckCircle2,
  Clock,
  Wallet,
  RotateCcw,
  Repeat,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getCurrentMonthString,
  isOverdue,
  shiftMonth,
} from '../lib/constants';
import { PriorityBadge } from '../components/Badges';

export default function PaymentsPage({
  refreshKey,
  onEditTask,
  onNewRecord,
  onDataChanged,
}) {
  const [month, setMonth] = useState(getCurrentMonthString());
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getTasks({
        category: 'Pagamentos',
        ...(showAllMonths ? {} : { month }),
      });
      setItems(res || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar pagamentos.');
    } finally {
      setLoading(false);
    }
  }, [month, showAllMonths]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const totals = useMemo(() => {
    let pending = 0;
    let paid = 0;
    let pendingCount = 0;
    let paidCount = 0;

    items.forEach((item) => {
      const value = Number(item.amount) || 0;
      if (item.is_paid) {
        paid += value;
        paidCount += 1;
      } else {
        pending += value;
        pendingCount += 1;
      }
    });

    return {
      pending,
      paid,
      total: pending + paid,
      pendingCount,
      paidCount,
    };
  }, [items]);

  async function handleTogglePaid(e, item) {
    e.stopPropagation();
    const nextPaid = !item.is_paid;
    try {
      setBusyId(item.id);
      const res = await api.toggleTaskPaid(item.id, nextPaid);
      if (res?.next_occurrence) {
        setNotice(
          `Próxima cobrança recorrente de "${res.next_occurrence.title}" agendada automaticamente para ${formatDate(res.next_occurrence.due_date)}.`
        );
      }
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar pagamento.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pagamentos</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Controle financeiro mensal com baixa em 1 clique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!showAllMonths && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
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
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Próximo mês"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowAllMonths((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              showAllMonths
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {showAllMonths ? 'Filtrar por mês' : 'Todos os meses'}
          </button>

          <button
            type="button"
            onClick={() =>
              onNewRecord({
                category: 'Pagamentos',
                type: 'payment',
                due_date: showAllMonths ? undefined : `${month}-10`,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Novo Pagamento
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="rounded-lg p-1 hover:bg-emerald-500/20"
            aria-label="Fechar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-300/60 bg-white p-5 shadow-sm dark:border-amber-800/50 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total Pendente
            </span>
            <Clock className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {formatCurrency(totals.pending)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {totals.pendingCount} conta(s) em aberto
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-300/60 bg-white p-5 shadow-sm dark:border-emerald-800/50 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total Pago
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          </div>
          <p className="mt-2.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatCurrency(totals.paid)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {totals.paidCount} conta(s) quitada(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total do Período
            </span>
            <Wallet className="h-5 w-5 text-indigo-500" />
          </div>
          <p className="mt-2.5 text-2xl font-bold">{formatCurrency(totals.total)}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {items.length} registro(s)
          </p>
        </div>
      </div>

      {/* Payments list */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Carregando pagamentos...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Wallet className="mx-auto h-10 w-10 text-amber-500/60" />
            <p className="mt-3 text-sm font-semibold">
              Nenhum pagamento encontrado {showAllMonths ? '' : `em ${formatMonthLabel(month)}`}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Adicione contas fixas ou avulsas com valor em R$ e data de vencimento.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {items.map((item) => {
              const overdue = !item.is_paid && isOverdue(item.due_date, item.status);
              return (
                <div
                  key={item.id}
                  onClick={() => onEditTask(item)}
                  className="flex cursor-pointer flex-col gap-3 px-5 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`truncate text-sm font-semibold ${
                          item.is_paid ? 'text-slate-400 line-through dark:text-slate-500' : ''
                        }`}
                      >
                        {item.title}
                      </p>
                      <PriorityBadge priority={item.priority} compact />
                      {item.is_recurring && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                          <Repeat className="h-3 w-3" />
                          Recorrente
                        </span>
                      )}
                      {overdue && (
                        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-red-600 dark:text-red-400">
                          Vencido
                        </span>
                      )}
                      {item.is_paid && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                          Pago
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Vencimento: {formatDate(item.due_date)}
                      {item.description ? ` • ${item.description}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <span className="text-base font-bold tabular-nums">
                      {item.amount !== null && item.amount !== undefined
                        ? formatCurrency(item.amount)
                        : '—'}
                    </span>

                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={(e) => handleTogglePaid(e, item)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                        item.is_paid
                          ? 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {item.is_paid ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reabrir
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Marcar como Pago
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
