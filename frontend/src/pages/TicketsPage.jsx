import { useCallback, useEffect, useState } from 'react';
import {
  Search,
  LayoutList,
  Columns3,
  Plus,
  Clock,
  X,
  ArrowRight,
  ArrowLeft,
  MessageSquare,
  Paperclip,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import {
  PRIORITY_LIST,
  STATUS_LIST,
  formatDate,
  isOverdue,
} from '../lib/constants';
import { CategoryBadge, PriorityBadge } from '../components/Badges';

const STATUS_ORDER = STATUS_LIST.map((s) => s.value);

export default function TicketsPage({
  categories,
  refreshKey,
  onEditTask,
  onNewRecord,
  onDataChanged,
}) {
  const { maskCurrency } = usePrivacy();
  const [tasks, setTasks] = useState([]);
  const [viewMode, setViewMode] = useState('kanban'); // 'list' | 'kanban'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverStatus, setDragOverStatus] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getTasks({
        search: search.trim() || undefined,
        category: filterCategory || undefined,
        priority: filterPriority || undefined,
        status: filterStatus || undefined,
      });
      setTasks(res || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar chamados.');
    } finally {
      setLoading(false);
    }
  }, [search, filterCategory, filterPriority, filterStatus]);

  useEffect(() => {
    const timer = setTimeout(load, 120);
    return () => clearTimeout(timer);
  }, [load, refreshKey]);

  async function handleMoveStatus(taskId, nextStatus) {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t))
    );
    try {
      await api.updateTaskStatus(taskId, nextStatus);
      onDataChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar status.');
      await load();
    }
  }

  function clearFilters() {
    setSearch('');
    setFilterCategory('');
    setFilterPriority('');
    setFilterStatus('');
  }

  const hasFilters = Boolean(search || filterCategory || filterPriority || filterStatus);

  function handleDrop(e, targetStatus) {
    e.preventDefault();
    const idStr = e.dataTransfer.getData('text/plain');
    const id = Number(idStr || draggedId);
    setDragOverStatus(null);
    setDraggedId(null);
    if (!id) return;
    const task = tasks.find((t) => t.id === id);
    if (!task || task.status === targetStatus) return;
    handleMoveStatus(id, targetStatus);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Chamados</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Controle de tarefas e chamados com prioridade, status e prazos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'kanban'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              Lista
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNewRecord({ type: 'ticket' })}
            className="hidden items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 sm:inline-flex"
          >
            <Plus className="h-4 w-4" />
            Novo Chamado
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título ou descrição..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
          />
        </div>

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">Todas as categorias</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.name}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">Todas prioridades</option>
          {PRIORITY_LIST.map((p) => (
            <option key={p.value} value={p.value}>
              {p.value} - {p.label}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Todos status</option>
            {STATUS_LIST.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="shrink-0 rounded-xl border border-slate-200 px-2.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              title="Limpar filtros"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Carregando chamados...
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {tasks.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Nenhum registro encontrado com os filtros atuais.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 md:hidden">
                {tasks.map((task) => {
                  const overdue = isOverdue(task.due_date, task.status);
                  return (
                    <div
                      key={`mob-${task.id}`}
                      onClick={() => onEditTask(task)}
                      className="cursor-pointer space-y-2.5 p-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-400">#{task.id}</span>
                          <p className="text-sm font-semibold">{task.title}</p>
                        </div>
                        <PriorityBadge priority={task.priority} compact />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CategoryBadge categories={categories} categoryName={task.category} size="xs" />
                        {task.comments_count > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                            <MessageSquare className="h-2.5 w-2.5" />
                            {task.comments_count}
                          </span>
                        )}
                        {task.attachments_count > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                            <Paperclip className="h-2.5 w-2.5" />
                            {task.attachments_count}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span
                          className={`inline-flex items-center gap-1 text-xs ${
                            overdue
                              ? 'font-semibold text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {formatDate(task.due_date)}
                        </span>
                        <select
                          value={task.status}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleMoveStatus(task.id, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                        >
                          {STATUS_LIST.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">Título</th>
                      <th className="px-4 py-3 font-medium">Categoria</th>
                      <th className="px-4 py-3 font-medium">Prioridade</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Prazo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {tasks.map((task) => {
                      const overdue = isOverdue(task.due_date, task.status);
                      return (
                        <tr
                          key={task.id}
                          onClick={() => onEditTask(task)}
                          className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-400">
                            #{task.id}
                          </td>
                          <td className="max-w-xs px-4 py-3">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-semibold">{task.title}</p>
                              {task.comments_count > 0 && (
                                <span
                                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                                  title={`${task.comments_count} acompanhamento(s)`}
                                >
                                  <MessageSquare className="h-2.5 w-2.5" />
                                  {task.comments_count}
                                </span>
                              )}
                              {task.attachments_count > 0 && (
                                <span
                                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                                  title={`${task.attachments_count} anexo(s)`}
                                >
                                  <Paperclip className="h-2.5 w-2.5" />
                                  {task.attachments_count}
                                </span>
                              )}
                            </div>
                            {task.amount !== null && task.amount !== undefined && (
                              <p className="text-xs text-amber-600 dark:text-amber-400">
                                {maskCurrency(task.amount)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <CategoryBadge categories={categories} categoryName={task.category} size="xs" />
                          </td>
                          <td className="px-4 py-3">
                            <PriorityBadge priority={task.priority} />
                          </td>
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={task.status}
                              onChange={(e) => handleMoveStatus(task.id, e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                            >
                              {STATUS_LIST.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs">
                            <span
                              className={
                                overdue
                                  ? 'font-semibold text-red-600 dark:text-red-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {formatDate(task.due_date)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STATUS_LIST.map((column) => {
            const colTasks = tasks.filter((t) => t.status === column.value);
            const colIndex = STATUS_ORDER.indexOf(column.value);
            const isOver = dragOverStatus === column.value;
            return (
              <div
                key={column.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStatus !== column.value) setDragOverStatus(column.value);
                }}
                onDragLeave={() => setDragOverStatus(null)}
                onDrop={(e) => handleDrop(e, column.value)}
                className={`flex min-h-[280px] flex-col rounded-2xl border border-t-4 bg-slate-100/60 p-3 transition dark:bg-slate-900/60 ${
                  column.columnAccent
                } ${
                  isOver
                    ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold">{column.label}</h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300">
                    {colTasks.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5">
                  {colTasks.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400 dark:border-slate-700">
                      Arraste um chamado aqui
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const overdue = isOverdue(task.due_date, task.status);
                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(task.id);
                            e.dataTransfer.setData('text/plain', String(task.id));
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => onEditTask(task)}
                          className={`cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/70 ${
                            draggedId === task.id ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              #{task.id}
                            </span>
                            <PriorityBadge priority={task.priority} compact />
                          </div>

                          <h3 className="mt-1.5 text-sm font-semibold leading-snug">
                            {task.title}
                          </h3>

                          {task.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                              {task.description}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <CategoryBadge
                              categories={categories}
                              categoryName={task.category}
                              size="xs"
                            />
                            {task.amount !== null && task.amount !== undefined && (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                {maskCurrency(task.amount)}
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] ${
                                  overdue
                                    ? 'font-semibold text-red-600 dark:text-red-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Clock className="h-3 w-3" />
                                {formatDate(task.due_date)}
                              </span>
                              {task.comments_count > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-400"
                                  title={`${task.comments_count} acompanhamento(s)`}
                                >
                                  <MessageSquare className="h-3 w-3" />
                                  {task.comments_count}
                                </span>
                              )}
                              {task.attachments_count > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-400"
                                  title={`${task.attachments_count} anexo(s)`}
                                >
                                  <Paperclip className="h-3 w-3" />
                                  {task.attachments_count}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              {colIndex > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleMoveStatus(task.id, STATUS_ORDER[colIndex - 1])}
                                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  title={`Mover para ${STATUS_LIST[colIndex - 1].label}`}
                                >
                                  <ArrowLeft className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {colIndex < STATUS_ORDER.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleMoveStatus(task.id, STATUS_ORDER[colIndex + 1])}
                                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                                  title={`Mover para ${STATUS_LIST[colIndex + 1].label}`}
                                >
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
