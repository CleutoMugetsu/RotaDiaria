import { useState } from 'react';
import { X, Plus, Trash2, AlertCircle, Lock } from 'lucide-react';
import { api } from '../lib/api';
import {
  AVAILABLE_ICON_NAMES,
  CATEGORY_COLOR_SWATCHES,
  getCategoryIcon,
} from '../lib/constants';

export default function CategoryModal({ isOpen, onClose, categories, onChanged }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_SWATCHES[5]);
  const [icon, setIcon] = useState('Tag');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }

    try {
      setSaving(true);
      await api.createCategory({ name: name.trim(), color, icon });
      setName('');
      await onChanged();
    } catch (err) {
      setError(err.message || 'Erro ao criar categoria.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat) {
    setError('');
    try {
      await api.deleteCategory(cat.id);
      await onChanged();
    } catch (err) {
      setError(err.message || 'Erro ao excluir categoria.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Categorias
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gerencie as categorias usadas em chamados, rotinas e calendário.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            {categories.map((cat) => {
              const Icon = getCategoryIcon(cat.icon);
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${cat.color}22`, color: cat.color }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {cat.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cat.is_default ? 'Categoria padrão' : 'Personalizada'}
                      </p>
                    </div>
                  </div>
                  {cat.is_default ? (
                    <Lock className="h-4 w-4 text-slate-400" title="Categoria padrão protegida" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDelete(cat)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      title="Excluir categoria"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Nova categoria
            </p>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Saúde, Estudos, Carro..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />

            <div>
              <span className="mb-2 block text-xs text-slate-500 dark:text-slate-400">Cor</span>
              <div className="flex flex-wrap gap-2">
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
              <span className="mb-2 block text-xs text-slate-500 dark:text-slate-400">Ícone</span>
              <div className="flex flex-wrap gap-2">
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
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800'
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
              <Plus className="h-4 w-4" />
              {saving ? 'Adicionando...' : 'Adicionar Categoria'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
