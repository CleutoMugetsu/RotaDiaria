import { useEffect, useState } from 'react';
import { X, Trash2, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';
import {
  PRIORITY_LIST,
  STATUS_LIST,
  isPaymentCategoryOrType,
} from '../lib/constants';

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'Casa',
  type: 'ticket',
  priority: 3,
  status: 'open',
  due_date: '',
  amount: '',
  is_paid: false,
};

function inferType(category) {
  if (category === 'Pagamentos') return 'payment';
  if (category === 'Datas Importantes') return 'event';
  return 'ticket';
}

export default function TaskModal({
  isOpen,
  onClose,
  onSaved,
  categories,
  initialTask = null,
  defaults = null,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const isEditing = Boolean(initialTask?.id);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setConfirmDelete(false);

    if (initialTask) {
      setForm({
        title: initialTask.title || '',
        description: initialTask.description || '',
        category: initialTask.category || (categories[0]?.name ?? 'Casa'),
        type: initialTask.type || inferType(initialTask.category),
        priority: initialTask.priority ?? 3,
        status: initialTask.status || 'open',
        due_date: initialTask.due_date ? String(initialTask.due_date).slice(0, 10) : '',
        amount:
          initialTask.amount !== null && initialTask.amount !== undefined
            ? String(initialTask.amount)
            : '',
        is_paid: Boolean(initialTask.is_paid),
      });
    } else {
      const defaultCategory = defaults?.category || categories[0]?.name || 'Casa';
      setForm({
        ...EMPTY_FORM,
        category: defaultCategory,
        type: defaults?.type || inferType(defaultCategory),
        due_date: defaults?.due_date ? String(defaults.due_date).slice(0, 10) : '',
        priority: defaults?.priority ?? 3,
        status: defaults?.status || 'open',
      });
    }
  }, [isOpen, initialTask, defaults, categories]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const showPaymentFields = isPaymentCategoryOrType(form.category, form.type);

  function handleCategoryChange(nextCategory) {
    setForm((prev) => ({
      ...prev,
      category: nextCategory,
      type: inferType(nextCategory),
    }));
  }

  function handlePaymentToggle(nextPaid) {
    setForm((prev) => ({
      ...prev,
      is_paid: nextPaid,
      status: nextPaid ? 'done' : prev.status === 'done' ? 'open' : prev.status,
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!form.title.trim()) {
      setError('Informe um título para o registro.');
      return;
    }

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      type: form.type,
      priority: Number(form.priority),
      status: showPaymentFields && form.is_paid ? 'done' : form.status,
      due_date: form.due_date || null,
      amount: showPaymentFields && form.amount !== '' ? Number(form.amount) : null,
      is_paid: showPaymentFields ? Boolean(form.is_paid) : false,
    };

    try {
      setSaving(true);
      const saved = isEditing
        ? await api.updateTask(initialTask.id, payload)
        : await api.createTask(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isEditing) return;
    try {
      setDeleting(true);
      await api.deleteTask(initialTask.id);
      onSaved(null);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao excluir registro.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isEditing ? 'Editar Registro' : 'Novo Registro'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEditing ? `ID #${initialTask.id}` : 'Chamado, data importante ou pagamento'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[80vh] space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Título *
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Ex.: Trocar lâmpada da sala, Pagar energia..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Categoria *
              </label>
              <select
                value={form.category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tipo
              </label>
              <select
                value={form.type}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ticket">Chamado (Ticket)</option>
                <option value="event">Data Importante</option>
                <option value="payment">Pagamento</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Prioridade
              </label>
              <select
                value={form.priority}
                onChange={(e) => setForm((p) => ({ ...p, priority: Number(e.target.value) }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {PRIORITY_LIST.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.value} - {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => {
                  const nextStatus = e.target.value;
                  setForm((p) => ({
                    ...p,
                    status: nextStatus,
                    is_paid: showPaymentFields ? nextStatus === 'done' : p.is_paid,
                  }));
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {STATUS_LIST.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Prazo / Data
              </label>
              <input
                type="date"
                value={form.due_date}
                onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {showPaymentFields && (
            <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-4 dark:border-amber-700/40 dark:bg-amber-950/25">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Detalhes de Pagamento (opcional)
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="0,00"
                    className="w-full rounded-xl border border-amber-300/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:border-amber-700/60 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">
                    Situação
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handlePaymentToggle(false)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        !form.is_paid
                          ? 'border-amber-500 bg-amber-500 text-slate-950'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Pendente
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePaymentToggle(true)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                        form.is_paid
                          ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Pago
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Descrição / Observações
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Detalhes adicionais, links, endereço ou passos..."
              className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div>
              {isEditing &&
                (!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                    >
                      {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl px-2.5 py-2 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      Cancelar
                    </button>
                  </div>
                ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
              >
                {saving ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Criar Registro'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
