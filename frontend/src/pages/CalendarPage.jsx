import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getCategoryMeta,
  getCurrentMonthString,
  getLocalDateString,
  isPaymentCategoryOrType,
  shiftMonth,
} from '../lib/constants';
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/Badges';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function CalendarPage({
  categories,
  refreshKey,
  onEditTask,
  onNewRecord,
  onDataChanged,
}) {
  const [month, setMonth] = useState(getCurrentMonthString());
  const [selectedDate, setSelectedDate] = useState(getLocalDateString());
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getTasks({ month });
      setTasks(res || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar calendário.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const tasksByDate = useMemo(() => {
    const map = new Map();
    tasks.forEach((task) => {
      if (!task.due_date) return;
      const key = String(task.due_date).slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(task);
    });
    return map;
  }, [tasks]);

  const calendarCells = useMemo(() => {
    const [year, m] = month.split('-').map(Number);
    const firstDay = new Date(year, m - 1, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, m, 0).getDate();

    const cells = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ day, dateStr });
    }
    return cells;
  }, [month]);

  const selectedItems = tasksByDate.get(selectedDate) || [];
  const todayStr = getLocalDateString();

  function goToToday() {
    const nowMonth = getCurrentMonthString();
    setMonth(nowMonth);
    setSelectedDate(getLocalDateString());
  }

  async function handleQuickPay(e, task) {
    e.stopPropagation();
    try {
      await api.toggleTaskPaid(task.id, !task.is_paid);
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar pagamento.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Calendário</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Chamados, pagamentos e datas importantes organizados por dia.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[155px] text-center text-sm font-semibold">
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
          <button
            type="button"
            onClick={goToToday}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Hoje
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Month Grid */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="py-2.5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-px bg-slate-200 dark:bg-slate-800">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[78px] bg-slate-50/70 dark:bg-slate-950/40 sm:min-h-[104px]"
                  />
                );
              }

              const dayItems = tasksByDate.get(cell.dateStr) || [];
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`flex min-h-[78px] flex-col items-stretch p-1.5 text-left transition sm:min-h-[104px] sm:p-2 ${
                    isSelected
                      ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-500 dark:bg-indigo-950/40'
                      : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday
                          ? 'bg-indigo-600 text-white'
                          : isSelected
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[10px] font-medium text-slate-400">
                        {dayItems.length}
                      </span>
                    )}
                  </div>

                  {/* Desktop chips */}
                  <div className="mt-1 hidden flex-1 flex-col gap-1 sm:flex">
                    {dayItems.slice(0, 3).map((item) => {
                      const meta = getCategoryMeta(categories, item.category);
                      return (
                        <div
                          key={item.id}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            item.status === 'done' ? 'opacity-50 line-through' : ''
                          }`}
                          style={{
                            backgroundColor: `${meta.color}25`,
                            color: meta.color,
                          }}
                          title={item.title}
                        >
                          {item.title}
                        </div>
                      );
                    })}
                    {dayItems.length > 3 && (
                      <span className="text-[10px] text-slate-400">
                        +{dayItems.length - 3} mais
                      </span>
                    )}
                  </div>

                  {/* Mobile dots */}
                  {dayItems.length > 0 && (
                    <div className="mt-auto flex flex-wrap gap-1 pt-1 sm:hidden">
                      {dayItems.slice(0, 5).map((item) => {
                        const meta = getCategoryMeta(categories, item.category);
                        return (
                          <span
                            key={item.id}
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                        );
                      })}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Day Detail Panel */}
        <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Itens do dia
            </p>
            <h2 className="mt-0.5 text-lg font-bold">{formatDate(selectedDate)}</h2>
            <button
              type="button"
              onClick={() => onNewRecord({ due_date: selectedDate })}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Novo item nesta data
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
            {loading ? (
              <p className="p-6 text-center text-sm text-slate-500">Carregando...</p>
            ) : selectedItems.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Dia livre!
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Nenhum chamado, evento ou pagamento para {formatDate(selectedDate)}.
                </p>
              </div>
            ) : (
              selectedItems.map((item) => {
                const isPay = isPaymentCategoryOrType(item.category, item.type);
                return (
                  <div
                    key={item.id}
                    onClick={() => onEditTask(item)}
                    className="cursor-pointer space-y-2 px-5 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-sm font-semibold ${
                          item.status === 'done' ? 'text-slate-400 line-through' : ''
                        }`}
                      >
                        {item.title}
                      </p>
                      <PriorityBadge priority={item.priority} compact />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <CategoryBadge
                        categories={categories}
                        categoryName={item.category}
                        size="xs"
                      />
                      <StatusBadge status={item.status} />
                    </div>

                    {isPay && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          {item.amount !== null && item.amount !== undefined
                            ? formatCurrency(item.amount)
                            : 'Valor não informado'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleQuickPay(e, item)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            item.is_paid
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 hover:bg-emerald-500 hover:text-slate-950 dark:text-amber-300'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {item.is_paid ? 'Pago' : 'Pagar'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
