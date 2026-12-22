import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Plus,
  Pencil,
  Trash2,
  Sun,
  Sunset,
  Moon,
  Clock,
  Settings2,
  X,
  RotateCcw,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  TIMES_OF_DAY,
  TIME_LABEL_MAP,
  formatShortDate,
  getLocalDateString,
} from '../lib/constants';
import { CategoryBadge } from '../components/Badges';

const TIME_ICONS = {
  manhã: Sun,
  tarde: Sunset,
  noite: Moon,
  qualquer: Clock,
};

export default function RoutinesPage({ categories, refreshKey }) {
  const [date, setDate] = useState(getLocalDateString());
  const [todayRoutines, setTodayRoutines] = useState([]);
  const [allRoutines, setAllRoutines] = useState([]);
  const [summary, setSummary] = useState({ total: 0, completed: 0, percentage: 0 });
  const [history, setHistory] = useState([]);
  const [groupBy, setGroupBy] = useState('period'); // 'period' | 'category'
  const [managing, setManaging] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form state for create/edit routine
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Higiene Pessoal');
  const [timeOfDay, setTimeOfDay] = useState('manhã');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError('');
      const [todayRes, histRes, listRes] = await Promise.all([
        api.getRoutinesToday(date),
        api.getRoutinesHistory(7),
        api.getRoutines(),
      ]);
      setTodayRoutines(todayRes.routines || []);
      setSummary(todayRes.summary || { total: 0, completed: 0, percentage: 0 });
      setHistory(histRes || []);
      setAllRoutines(listRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar rotinas.');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function handleToggle(routine) {
    const optimisticCompleted = !routine.completed;
    setTodayRoutines((prev) =>
      prev.map((r) => (r.id === routine.id ? { ...r, completed: optimisticCompleted } : r))
    );

    try {
      const res = await api.toggleRoutine(routine.id, {
        date,
        completed: optimisticCompleted,
      });
      setSummary(res.summary);
      const histRes = await api.getRoutinesHistory(7);
      setHistory(histRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao atualizar rotina.');
      await load();
    }
  }

  function startEdit(routine) {
    setEditingId(routine.id);
    setTitle(routine.title);
    setCategory(routine.category);
    setTimeOfDay(routine.time_of_day);
    setManaging(true);
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setCategory(categories.find((c) => c.name === 'Higiene Pessoal')?.name || categories[0]?.name || 'Casa');
    setTimeOfDay('manhã');
  }

  async function handleSaveRoutine(e) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Informe um título para a rotina.');
      return;
    }

    try {
      setSaving(true);
      setError('');
      const payload = {
        title: title.trim(),
        category,
        time_of_day: timeOfDay,
        active: true,
      };
      if (editingId) {
        await api.updateRoutine(editingId, payload);
      } else {
        await api.createRoutine(payload);
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err.message || 'Erro ao salvar rotina.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(routine) {
    try {
      await api.updateRoutine(routine.id, { active: !routine.active });
      await load();
    } catch (err) {
      setError(err.message || 'Erro ao alterar status da rotina.');
    }
  }

  async function handleDeleteRoutine(routine) {
    try {
      await api.deleteRoutine(routine.id);
      if (editingId === routine.id) resetForm();
      await load();
    } catch (err) {
      setError(err.message || 'Erro ao excluir rotina.');
    }
  }

  const grouped = useMemo(() => {
    if (groupBy === 'period') {
      return TIMES_OF_DAY.map((slot) => ({
        key: slot.value,
        label: slot.label,
        subtitle: slot.range,
        icon: TIME_ICONS[slot.value] || Clock,
        items: todayRoutines.filter((r) => r.time_of_day === slot.value),
      })).filter((g) => g.items.length > 0);
    }

    const map = new Map();
    todayRoutines.forEach((r) => {
      if (!map.has(r.category)) map.set(r.category, []);
      map.get(r.category).push(r);
    });
    return Array.from(map.entries()).map(([catName, items]) => ({
      key: catName,
      label: catName,
      subtitle: `${items.filter((i) => i.completed).length}/${items.length} concluídas`,
      icon: null,
      items,
    }));
  }, [todayRoutines, groupBy]);

  const isToday = date === getLocalDateString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rotina Diária</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Checklist que reseta automaticamente à meia-noite mantendo seu histórico.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value || getLocalDateString())}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          />
          {!isToday && (
            <button
              type="button"
              onClick={() => setDate(getLocalDateString())}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Hoje
            </button>
          )}
          <button
            type="button"
            onClick={() => setManaging((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              managing
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-indigo-600 text-white hover:bg-indigo-500'
            }`}
          >
            {managing ? <X className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />}
            {managing ? 'Fechar Gerenciador' : 'Gerenciar Rotinas'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Progress & 7-day history */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Progresso {isToday ? 'de hoje' : `de ${formatShortDate(date)}`}
              </p>
              <p className="mt-1 text-3xl font-bold tracking-tight">{summary.percentage}%</p>
            </div>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {summary.completed} de {summary.total} {summary.total === 1 ? 'tarefa' : 'tarefas'}
            </p>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${summary.percentage}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Últimos 7 dias
          </p>
          <div className="mt-4 flex h-16 items-end justify-between gap-2">
            {history.map((day) => {
              const selected = day.date === date;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setDate(day.date)}
                  className="group flex flex-1 flex-col items-center gap-1"
                  title={`${formatShortDate(day.date)}: ${day.completed}/${day.total} (${day.percentage}%)`}
                >
                  <div className="flex h-12 w-full items-end overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`w-full rounded-md transition-all ${
                        day.percentage === 100
                          ? 'bg-emerald-500'
                          : selected
                          ? 'bg-indigo-500'
                          : 'bg-indigo-400/70 dark:bg-indigo-500/60'
                      }`}
                      style={{ height: `${Math.max(day.percentage, day.total > 0 ? 6 : 0)}%` }}
                    />
                  </div>
                  <span
                    className={`text-[10px] ${
                      selected
                        ? 'font-bold text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {day.date.slice(8, 10)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Manage Routines Panel */}
      {managing && (
        <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm dark:border-indigo-900/60 dark:bg-slate-900">
          <h2 className="text-base font-semibold">
            {editingId ? 'Editar Rotina Recorrente' : 'Adicionar Rotina Recorrente'}
          </h2>
          <form onSubmit={handleSaveRoutine} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Escovar os dentes, Beber 2L de água..."
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 sm:col-span-5"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 sm:col-span-3"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
            <select
              value={timeOfDay}
              onChange={(e) => setTimeOfDay(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 sm:col-span-2"
            >
              {TIMES_OF_DAY.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {editingId ? 'Salvar' : 'Criar'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-300 px-2.5 text-xs dark:border-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </form>

          {allRoutines.length > 0 && (
            <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {allRoutines.map((r) => (
                <div
                  key={r.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 ${
                    !r.active ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-medium">{r.title}</span>
                    <CategoryBadge categories={categories} categoryName={r.category} size="xs" />
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {TIME_LABEL_MAP[r.time_of_day]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(r)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {r.active ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(r)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      title="Editar"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoutine(r)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Grouping Toggle */}
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setGroupBy('period')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              groupBy === 'period'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Por Período
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('category')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              groupBy === 'category'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Por Categoria
          </button>
        </div>
      </div>

      {/* Checklist Groups */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Carregando rotinas...
        </div>
      ) : todayRoutines.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-base font-semibold">Nenhuma rotina cadastrada ainda</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Adicione hábitos diários como Higiene Pessoal, exercícios ou tarefas rápidas da Casa.
          </p>
          <button
            type="button"
            onClick={() => setManaging(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Adicionar Primeira Rotina
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {grouped.map((group) => {
            const Icon = group.icon;
            const doneCount = group.items.filter((i) => i.completed).length;
            return (
              <section
                key={group.key}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    {Icon && (
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500">
                        <Icon className="h-4 w-4" />
                      </span>
                    )}
                    <div>
                      <h3 className="text-sm font-semibold">{group.label}</h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {group.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {doneCount}/{group.items.length}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleToggle(item)}
                      className="flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                          item.completed
                            ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                            : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                        }`}
                      >
                        {item.completed && <Check className="h-4 w-4 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium transition ${
                            item.completed
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <CategoryBadge
                            categories={categories}
                            categoryName={item.category}
                            size="xs"
                          />
                          {groupBy === 'category' && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {TIME_LABEL_MAP[item.time_of_day]}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
