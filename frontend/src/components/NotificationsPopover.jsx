import {
  Bell,
  X,
  RefreshCw,
  Ticket,
  Wallet,
  CreditCard,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { formatDate } from '../lib/constants';

const REASON_LABELS = {
  overdue: 'Atrasado',
  due_today: 'Vence hoje',
  due_tomorrow: 'Vence amanhã',
  due_soon: 'Vence em breve',
  closing_soon: 'Fecha em breve',
  urgent: 'Urgente',
};

function getSeverityClasses(severity) {
  if (severity === 'critical') {
    return {
      card: 'border-red-200 bg-red-50/70 hover:bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 dark:hover:bg-red-950/50',
      badge: 'bg-red-500/15 text-red-700 dark:text-red-300',
      icon: 'text-red-500',
    };
  }
  if (severity === 'warning') {
    return {
      card: 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/25 dark:hover:bg-amber-950/45',
      badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
      icon: 'text-amber-500',
    };
  }
  return {
    card: 'border-sky-200 bg-sky-50/70 hover:bg-sky-50 dark:border-sky-900/60 dark:bg-sky-950/25 dark:hover:bg-sky-950/45',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    icon: 'text-sky-500',
  };
}

function formatDaysHint(item) {
  if (item.days_diff === null || item.days_diff === undefined) return '';
  if (item.days_diff < 0) return `há ${Math.abs(item.days_diff)} dia(s)`;
  if (item.days_diff === 0) return 'hoje';
  if (item.days_diff === 1) return 'amanhã';
  return `em ${item.days_diff} dias`;
}

export default function NotificationsPopover({
  isOpen,
  onClose,
  summary,
  loading,
  onRefresh,
  onSelectTask,
  onSelectTransaction,
  onSelectInvoice,
}) {
  const { maskCurrency } = usePrivacy();

  if (!isOpen) return null;

  const tasks = summary?.tasks || [];
  const transactions = summary?.transactions || [];
  const invoices = summary?.card_invoices || [];
  const total = summary?.counts?.total || 0;
  const critical = summary?.counts?.critical || 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/60 p-4 pt-16 backdrop-blur-sm lg:justify-start lg:pl-[272px] lg:pt-20"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Central de Alertas"
        className="flex max-h-[78vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-indigo-500" />
            <div>
              <h2 className="text-sm font-semibold">Central de Alertas</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {total === 0
                  ? 'Nenhum alerta pendente'
                  : `${total} alerta(s) • ${critical} crítico(s)`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Atualizar alertas"
              aria-label="Atualizar alertas"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Fechar alertas"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading && !summary ? (
            <p className="py-10 text-center text-xs text-slate-500">Carregando alertas...</p>
          ) : total === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/60 px-4 py-10 text-center dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="mt-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                Tudo em dia!
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Não há chamados críticos, contas ou faturas próximas do vencimento.
              </p>
            </div>
          ) : (
            <>
              {/* Tasks */}
              {tasks.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Ticket className="h-3.5 w-3.5 text-indigo-500" />
                    Chamados ({tasks.length})
                  </h3>
                  <div className="space-y-2">
                    {tasks.map((task) => {
                      const cls = getSeverityClasses(task.severity);
                      const hint = formatDaysHint(task);
                      return (
                        <button
                          key={`nt-${task.id}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectTask?.(task);
                          }}
                          className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition ${cls.card}`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <span className="mr-1.5 font-mono text-[10px] text-slate-400">
                                #{task.id}
                              </span>
                              {task.title}
                            </p>
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {task.severity === 'critical' ? (
                                <AlertTriangle className={`h-3 w-3 ${cls.icon}`} />
                              ) : (
                                <Clock className={`h-3 w-3 ${cls.icon}`} />
                              )}
                              <span>
                                {task.category}
                                {task.due_date ? ` • ${formatDate(task.due_date)}` : ''}
                                {hint ? ` (${hint})` : ''}
                              </span>
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls.badge}`}>
                            {REASON_LABELS[task.reason] || task.reason}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Transactions */}
              {transactions.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Wallet className="h-3.5 w-3.5 text-amber-500" />
                    Lançamentos Pendentes ({transactions.length})
                  </h3>
                  <div className="space-y-2">
                    {transactions.map((tx) => {
                      const cls = getSeverityClasses(tx.severity);
                      const hint = formatDaysHint(tx);
                      return (
                        <button
                          key={`ntx-${tx.id}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectTransaction?.(tx);
                          }}
                          className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition ${cls.card}`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {tx.description}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDate(tx.date)}
                              {hint ? ` (${hint})` : ''}
                              {tx.account_name ? ` • ${tx.account_name}` : ''}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100">
                              {maskCurrency(tx.amount)}
                            </p>
                            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls.badge}`}>
                              {REASON_LABELS[tx.reason] || tx.reason}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Card Invoices */}
              {invoices.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <CreditCard className="h-3.5 w-3.5 text-purple-500" />
                    Faturas de Cartão ({invoices.length})
                  </h3>
                  <div className="space-y-2">
                    {invoices.map((inv) => {
                      const cls = getSeverityClasses(inv.severity);
                      const hint = formatDaysHint(inv);
                      return (
                        <button
                          key={`ninv-${inv.credit_card_id}-${inv.period}`}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectInvoice?.(inv);
                          }}
                          className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition ${cls.card}`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {inv.card_name}
                              <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                                ({inv.period})
                              </span>
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {inv.reason === 'closing_soon'
                                ? `Fecha ${formatDate(inv.closing_date)}`
                                : `Vence ${formatDate(inv.due_date)}`}
                              {hint ? ` (${hint})` : ''}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-bold tabular-nums text-purple-600 dark:text-purple-300">
                              {maskCurrency(inv.amount)}
                            </p>
                            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls.badge}`}>
                              {REASON_LABELS[inv.reason] || inv.reason}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
