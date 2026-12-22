import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Wallet,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import {
  formatDate,
  formatRelativeFinancialDate,
  getCurrentMonthString,
  getLocalDateString,
  isOverdue,
} from '../lib/constants';
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/Badges';

export default function DashboardPage({
  categories,
  refreshKey,
  onNavigate,
  onEditTask,
  onNewRecord,
  onDataChanged,
}) {
  const { maskCurrency } = usePrivacy();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getDashboard(getLocalDateString(), getCurrentMonthString());
      setData(res);
    } catch (err) {
      setError(err.message || 'Não foi possível carregar o dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function handleQuickPayTransaction(tx) {
    try {
      setBusyId(`tx-${tx.id}`);
      await api.toggleTransactionStatus(tx.id, 'paid');
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao dar baixa no lançamento.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickDone(e, task) {
    e.stopPropagation();
    try {
      setBusyId(`tk-${task.id}`);
      await api.updateTaskStatus(task.id, 'done');
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao concluir registro.');
    } finally {
      setBusyId(null);
    }
  }

  const counters = data?.counters || {
    urgentOpenCount: 0,
    totalOpenTickets: 0,
    routineToday: { total: 0, completed: 0, percentage: 0 },
    weekEventsCount: 0,
  };

  const finance = data?.finance || {
    monthlyIncome: 0,
    monthlyExpense: 0,
    totalAccountsBalance: 0,
    pendingTransactionsCount: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Visão unificada de hoje ({formatDate(data?.date || getLocalDateString())})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Unified KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="flex flex-col justify-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-emerald-400/70 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Receita Mensal
            </span>
            <TrendingUp className="h-4 w-4 shrink-0 text-emerald-500" />
          </div>
          <p className="mt-2 text-lg font-bold text-emerald-600 dark:text-emerald-400 sm:text-xl">
            {loading ? '—' : maskCurrency(finance.monthlyIncome)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="flex flex-col justify-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-red-400/70 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Despesa Mensal
            </span>
            <TrendingDown className="h-4 w-4 shrink-0 text-red-500" />
          </div>
          <p className="mt-2 text-lg font-bold text-red-600 dark:text-red-400 sm:text-xl">
            {loading ? '—' : maskCurrency(finance.monthlyExpense)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="flex flex-col justify-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-amber-400/70 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Saldo Geral
            </span>
            <Wallet className="h-4 w-4 shrink-0 text-amber-500" />
          </div>
          <p className="mt-2 text-lg font-bold sm:text-xl">
            {loading ? '—' : maskCurrency(finance.totalAccountsBalance)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tickets')}
          className="flex flex-col justify-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-orange-400/70 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Urgentes / Altos
            </span>
            <AlertTriangle className="h-4 w-4 shrink-0 text-orange-500" />
          </div>
          <p className="mt-2 text-lg font-bold sm:text-xl">
            {loading ? '—' : counters.urgentOpenCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {counters.totalOpenTickets} chamado(s) aberto(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('routines')}
          className="col-span-2 flex flex-col justify-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-indigo-400/70 dark:border-slate-800 dark:bg-slate-900 sm:col-span-1"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Rotina Hoje
            </span>
            <CheckSquare className="h-4 w-4 shrink-0 text-indigo-500" />
          </div>
          <p className="mt-2 text-lg font-bold sm:text-xl">
            {loading ? '—' : `${counters.routineToday.percentage}%`}
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${counters.routineToday.percentage}%` }}
            />
          </div>
        </button>
      </div>

      {/* Main Highlight Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Priority Tickets (GLPI style) */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold">Fila de Prioridade</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chamados ordenados por maior urgência e prazo mais próximo
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
            >
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Carregando...</div>
            ) : (data?.priorityTasks?.length || 0) === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500/70" />
                <p className="mt-2 text-sm font-medium">Tudo em dia!</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Nenhum chamado ou pendência aberta no momento.
                </p>
              </div>
            ) : (
              data.priorityTasks.map((task) => {
                const overdue = isOverdue(task.due_date, task.status);
                return (
                  <div
                    key={task.id}
                    onClick={() => onEditTask(task)}
                    className="flex cursor-pointer flex-col gap-3 px-5 py-3.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-400">#{task.id}</span>
                        <p className="truncate text-sm font-semibold">{task.title}</p>
                        {overdue && (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-red-600 dark:text-red-400">
                            Atrasado
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <PriorityBadge priority={task.priority} compact />
                        <CategoryBadge categories={categories} categoryName={task.category} size="xs" />
                        <StatusBadge status={task.status} />
                        <span
                          className={`inline-flex items-center gap-1 text-xs ${
                            overdue
                              ? 'font-medium text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {formatDate(task.due_date)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === `tk-${task.id}`}
                      onClick={(e) => handleQuickDone(e, task)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:text-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Concluir
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Secondary Column */}
        <div className="space-y-6">
          {/* Upcoming Transactions */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold">Lançamentos Pendentes</h2>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="shrink-0 whitespace-nowrap text-xs font-medium text-amber-700 hover:text-amber-600 dark:text-amber-400"
              >
                Financeiro
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(data?.upcomingTransactions?.length || 0) === 0 ? (
                <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nenhum lançamento pendente.
                </p>
              ) : (
                data.upcomingTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{tx.description}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className={isOverdue(tx.date, 'open') ? 'font-medium text-red-600 dark:text-red-400' : ''}>
                          {formatRelativeFinancialDate(tx.date, 'due')}
                        </span>{' '}
                        •{' '}
                        <span
                          className={
                            tx.type === 'income'
                              ? 'font-medium text-emerald-600 dark:text-emerald-400'
                              : 'font-medium text-red-600 dark:text-red-400'
                          }
                        >
                          {maskCurrency(tx.amount)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === `tx-${tx.id}`}
                      onClick={() => handleQuickPayTransaction(tx)}
                      className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-50 dark:text-emerald-300"
                    >
                      {tx.type === 'income' ? 'Receber' : 'Pagar'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Week Events */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold">Eventos da Semana</h2>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-purple-600 hover:text-purple-500 dark:text-purple-400"
              >
                Calendário
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(data?.weekEvents?.length || 0) === 0 ? (
                <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  Sem vencimentos ou datas nos próximos 7 dias.
                </p>
              ) : (
                data.weekEvents.slice(0, 6).map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => onEditTask(ev)}
                    className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{ev.title}</p>
                      <div className="mt-1">
                        <CategoryBadge categories={categories} categoryName={ev.category} size="xs" />
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {formatDate(ev.due_date)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
