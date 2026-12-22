import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, AlertCircle, X, Check } from 'lucide-react';
import { api } from '../lib/api';
import {
  AVAILABLE_ICON_NAMES,
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_TYPES,
  CATEGORY_TYPE_LABELS,
  getCategoryIcon,
} from '../lib/constants';

export default function CategoriesPage({ categories, onChanged }) {
  const [filterType, setFilterType] = useState('all'); // 'all' | 'both' | 'task' | 'finance'
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [icon, setIcon] = useState('Tag');
  const [type, setType] = useState('both');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    if (filterType === 'all') return categories;
    return categories.filter((c) => c.type === filterType);
  }, [categories, filterType]);

  function resetForm() {
    setEditingId(null);
    setName('');
    setColor(CATEGORY_COLOR_SWATCHES[0]);
    setIcon('Tag');
    setType('both');
    setError('');
  }

  function startEdit(cat) {
    setEditingId(cat.id);
    setName(cat.name);
    setColor(cat.color || '#64748b');
    setIcon(cat.icon || 'Tag');
    setType(cat.type || 'both');
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    try {
      setSaving(true);
      const payload = { name: name.trim(), color, icon, type };
      if (editingId) {
        await api.updateCategory(editingId, payload);
      } else {
        await api.createCategory(payload);
      }
      resetForm();
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao salvar categoria.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat) {
    setError('');
    if (!window.confirm(`Excluir a categoria "${cat.name}"?`)) return;
    try {
      await api.deleteCategory(cat.id);
      if (editingId === cat.id) resetForm();
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao excluir categoria.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Categorias</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Personalize suas próprias categorias para uso pessoal ou empresarial.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">
              {editingId ? 'Editar Categoria' : 'Nova Categoria'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Cancelar edição"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Nome *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Marketing, Saúde, Mercado..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Uso da Categoria
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              >
                {CATEGORY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Cor
              </span>
              <div className="grid grid-cols-5 gap-2">
                {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    className={`h-7 w-7 rounded-full transition ${
                      color === swatch
                        ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                        : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={swatch}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Ícone
              </span>
              <div className="grid grid-cols-6 gap-2">
                {AVAILABLE_ICON_NAMES.map((iconName) => {
                  const IconComp = getCategoryIcon(iconName);
                  return (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => setIcon(iconName)}
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                        icon === iconName
                          ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                      title={iconName}
                    >
                      <IconComp className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
            >
              {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Categoria'}
            </button>
          </form>
        </section>

        {/* List */}
        <section className="space-y-4 xl:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { value: 'all', label: `Todas (${categories.length})` },
              { value: 'both', label: 'Ambos' },
              { value: 'task', label: 'Chamados / Rotinas' },
              { value: 'finance', label: 'Financeiro' },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setFilterType(tab.value)}
                className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                  filterType === tab.value
                    ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filtered.map((cat) => {
              const Icon = getCategoryIcon(cat.icon);
              const isSelected = editingId === cat.id;
              return (
                <div
                  key={cat.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm transition dark:bg-slate-900 ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: `${cat.color}22`, color: cat.color }}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{cat.name}</p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {CATEGORY_TYPE_LABELS[cat.type] || 'Ambos'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      title="Editar"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(cat)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
