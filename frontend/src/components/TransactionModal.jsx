import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Layers,
  Repeat,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from './CurrencyCalculatorInput';
import {
  CONDITION_LABELS,
  PAYMENT_METHODS,
  RECURRENCE_FREQUENCIES,
  TRANSACTION_CONDITIONS,
  WEEKDAY_OPTIONS,
  formatCurrency,
} from '../lib/constants';

const FREQUENCY_LABELS = Object.fromEntries(
  RECURRENCE_FREQUENCIES.map((f) => [f.value, f.label])
);

function getWeekdayFromDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 1;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function DeleteScopeModal({ item, onClose, onConfirm, busy = false }) {
  if (!item) return null;
  const isInstallment = Boolean(item.installment_group_id);
  const groupLabel = isInstallment ? 'parcelamento' : 'recorrência';
  const countLabel =
    isInstallment && item.installment_number && item.installment_total
      ? ` (${item.installment_number} de ${item.installment_total})`
      : '';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold">Excluir lançamento em grupo</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {item.description}
            </span>
            {countLabel} faz parte de um {groupLabel}. Qual escopo deseja excluir?
          </p>

          <div className="space-y-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm('single')}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-slate-800 transition hover:border-red-400 hover:bg-red-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:border-red-500/70 dark:hover:bg-red-950/30"
            >
              <span>Apenas este</span>
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                Mantém os demais
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm('future')}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-slate-800 transition hover:border-red-400 hover:bg-red-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:border-red-500/70 dark:hover:bg-red-950/30"
            >
              <span>Este e os próximos</span>
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                A partir desta data
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm('all')}
              className="flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
            >
              <span>Todos do grupo</span>
              <span className="text-[11px] font-normal text-red-600/80 dark:text-red-300/80">
                Remove toda a série
              </span>
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TransactionModal({
  item,
  defaultType = 'expense',
  defaultOriginAccountId = null,
  defaultDate,
  categories,
  accounts,
  creditCards,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(item?.id);
  const initialType = item?.type || defaultType || 'expense';
  const initialDate = item?.date ? String(item.date).slice(0, 10) : defaultDate;
  const isGrouped = Boolean(item?.installment_group_id || item?.recurrence_group_id);

  const defaultSource = item?.credit_card_id
    ? `card:${item.credit_card_id}`
    : item?.account_id
    ? `acc:${item.account_id}`
    : defaultOriginAccountId
    ? `acc:${defaultOriginAccountId}`
    : accounts[0]
    ? `acc:${accounts[0].id}`
    : '';

  const initialOriginId = item?.account_id
    ? String(item.account_id)
    : defaultOriginAccountId
    ? String(defaultOriginAccountId)
    : accounts[0]
    ? String(accounts[0].id)
    : '';

  const defaultTransferDest = item?.transfer_account_id
    ? String(item.transfer_account_id)
    : accounts.find((a) => String(a.id) !== initialOriginId)?.id
    ? String(accounts.find((a) => String(a.id) !== initialOriginId).id)
    : '';

  const [form, setForm] = useState({
    description: item?.description || '',
    amount: item?.amount !== undefined ? String(item.amount) : '',
    type: initialType,
    category_id: item?.category_id ? String(item.category_id) : '',
    date: initialDate,
    status: item?.status || (initialType === 'transfer' ? 'paid' : 'pending'),
    source: defaultSource,
    origin_account_id: initialOriginId,
    transfer_account_id: defaultTransferDest,
    payment_method:
      item?.payment_method ||
      (initialType === 'transfer' ? 'bank_transfer' : item?.credit_card_id ? 'credit_card' : ''),
    condition: item?.condition || 'spot',
    installment_total: '2',
    amount_mode: 'installment',
    recurrence_frequency: item?.recurrence_frequency || 'monthly',
    recurrence_weekdays: [getWeekdayFromDate(initialDate)],
    recurrence_limit_mode: 'horizon',
    horizon_months: '3',
    recurrence_count: '12',
  });

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteScope, setShowDeleteScope] = useState(false);
  const [error, setError] = useState('');

  const installmentPreview = useMemo(() => {
    const amountNum = parseCurrencyInput(form.amount);
    const total = Number(form.installment_total);
    if (!Number.isFinite(amountNum) || amountNum <= 0 || !Number.isInteger(total) || total < 2) {
      return null;
    }
    if (form.amount_mode === 'total') {
      const per = Math.round((amountNum / total) * 100) / 100;
      return `${total}x de ~${formatCurrency(per)} (total ${formatCurrency(amountNum)})`;
    }
    return `${total}x de ${formatCurrency(amountNum)} (total ${formatCurrency(amountNum * total)})`;
  }, [form.amount, form.installment_total, form.amount_mode]);

  function handleTypeChange(nextType) {
    setForm((prev) => {
      const next = { ...prev, type: nextType };
      if (nextType === 'transfer') {
        if (!prev.payment_method || prev.payment_method === 'credit_card') {
          next.payment_method = 'bank_transfer';
        }
        if (!prev.origin_account_id && accounts[0]) {
          next.origin_account_id = String(accounts[0].id);
        }
        if (
          !prev.transfer_account_id ||
          prev.transfer_account_id === next.origin_account_id
        ) {
          const alt = accounts.find((a) => String(a.id) !== next.origin_account_id);
          next.transfer_account_id = alt ? String(alt.id) : '';
        }
      } else {
        if (nextType === 'income' && prev.source.startsWith('card:')) {
          next.source = accounts[0] ? `acc:${accounts[0].id}` : '';
          if (prev.payment_method === 'credit_card') next.payment_method = '';
        }
      }
      return next;
    });
  }

  function handleSourceChange(value) {
    setForm((prev) => {
      const next = { ...prev, source: value };
      if (value.startsWith('card:')) {
        next.payment_method = 'credit_card';
      } else if (prev.payment_method === 'credit_card') {
        next.payment_method = '';
      }
      return next;
    });
  }

  function toggleWeekday(dayVal) {
    setForm((prev) => {
      const exists = prev.recurrence_weekdays.includes(dayVal);
      if (exists && prev.recurrence_weekdays.length === 1) return prev;
      return {
        ...prev,
        recurrence_weekdays: exists
          ? prev.recurrence_weekdays.filter((d) => d !== dayVal)
          : [...prev.recurrence_weekdays, dayVal].sort((a, b) => a - b),
      };
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const amountNum = parseCurrencyInput(form.amount);
    if (!form.description.trim() || form.amount === '' || !Number.isFinite(amountNum) || amountNum < 0) {
      setError('Preencha descrição e valor válido.');
      return;
    }

    const isTransfer = form.type === 'transfer';
    if (isTransfer) {
      if (!form.origin_account_id || !form.transfer_account_id) {
        setError('Selecione a conta de origem e a conta de destino.');
        return;
      }
      if (form.origin_account_id === form.transfer_account_id) {
        setError('A conta de destino deve ser diferente da conta de origem.');
        return;
      }
    }

    const payload = {
      description: form.description.trim(),
      amount: amountNum,
      type: form.type,
      category_id: isTransfer || !form.category_id ? null : Number(form.category_id),
      date: form.date,
      status: form.status,
      account_id: isTransfer
        ? Number(form.origin_account_id)
        : form.source.startsWith('acc:')
        ? Number(form.source.slice(4))
        : null,
      transfer_account_id: isTransfer ? Number(form.transfer_account_id) : null,
      credit_card_id:
        !isTransfer && form.source.startsWith('card:') ? Number(form.source.slice(5)) : null,
      payment_method: form.payment_method || null,
    };

    if (!isEdit) {
      payload.condition = form.condition;
      if (form.condition === 'installment') {
        const total = Number(form.installment_total);
        if (!Number.isInteger(total) || total < 2 || total > 120) {
          setError('Informe um número de parcelas entre 2 e 120.');
          return;
        }
        payload.installment_total = total;
        payload.amount_mode = form.amount_mode;
      } else if (form.condition === 'recurring') {
        payload.recurrence_frequency = form.recurrence_frequency;
        if (form.recurrence_frequency === 'custom_days') {
          payload.recurrence_weekdays = form.recurrence_weekdays;
        }
        if (form.recurrence_limit_mode === 'count') {
          const count = Number(form.recurrence_count);
          if (!Number.isInteger(count) || count < 2 || count > 120) {
            setError('A quantidade de ocorrências deve estar entre 2 e 120.');
            return;
          }
          payload.recurrence_count = count;
        } else {
          const horizon = Number(form.horizon_months);
          if (!Number.isInteger(horizon) || horizon < 1 || horizon > 24) {
            setError('O horizonte deve estar entre 1 e 24 meses.');
            return;
          }
          payload.horizon_months = horizon;
        }
      }
    }

    try {
      setSaving(true);
      if (isEdit) {
        await api.updateTransaction(item.id, payload);
      } else {
        await api.createTransaction(payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar lançamento.');
    } finally {
      setSaving(false);
    }
  }

  async function executeDelete(scope = 'single') {
    try {
      setDeleting(true);
      setError('');
      await api.deleteTransaction(item.id, scope);
      setShowDeleteScope(false);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao excluir lançamento.');
      setShowDeleteScope(false);
    } finally {
      setDeleting(false);
    }
  }

  function handleDeleteClick() {
    if (isGrouped) {
      setShowDeleteScope(true);
      return;
    }
    if (window.confirm('Excluir este lançamento?')) {
      executeDelete('single');
    }
  }

  const title = isEdit
    ? 'Editar Lançamento'
    : form.type === 'income'
    ? 'Nova Receita'
    : form.type === 'transfer'
    ? 'Nova Transferência'
    : 'Nova Despesa';

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h3 className="text-base font-semibold">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Fechar modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            {/* Scrollable body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Type selector */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                    form.type === 'expense'
                      ? 'bg-red-500 text-white shadow-sm'
                      : 'border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  Despesa
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                    form.type === 'income'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  Receita
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('transfer')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                    form.type === 'transfer'
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Transferência
                </button>
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="tx-description"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Descrição
                </label>
                <input
                  id="tx-description"
                  name="description"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder={
                    form.type === 'transfer'
                      ? 'Ex.: Reserva mensal, Pix entre contas...'
                      : 'Ex.: Supermercado, Salário...'
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  autoFocus
                />
              </div>

              {/* Amount & Date */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="tx-amount"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    {form.condition === 'installment' && !isEdit
                      ? form.amount_mode === 'total'
                        ? 'Valor Total (R$)'
                        : 'Valor da Parcela (R$)'
                      : 'Valor (R$)'}
                  </label>
                  <CurrencyCalculatorInput
                    id="tx-amount"
                    name="amount"
                    value={form.amount}
                    onChange={(nextVal) => setForm((p) => ({ ...p, amount: nextVal }))}
                    placeholder="0,00 ou 45,50 + 12,90"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-date"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Data {form.condition === 'installment' && !isEdit ? '(1ª parcela)' : ''}
                  </label>
                  <input
                    id="tx-date"
                    name="date"
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              {/* Accounts for transfer OR Category + Account/Card */}
              {form.type === 'transfer' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="tx-origin-account"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Conta de Origem
                    </label>
                    <select
                      id="tx-origin-account"
                      name="origin_account_id"
                      value={form.origin_account_id}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, origin_account_id: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">Selecione...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="tx-dest-account"
                      className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Conta de Destino
                    </label>
                    <select
                      id="tx-dest-account"
                      name="transfer_account_id"
                      value={form.transfer_account_id}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, transfer_account_id: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">Selecione...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="tx-category"
                        className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Categoria
                      </label>
                      <select
                        id="tx-category"
                        name="category_id"
                        value={form.category_id}
                        onChange={(e) => setForm((p) => ({ ...p, category_id: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="">Sem categoria</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="tx-source"
                        className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                      >
                        Conta / Cartão
                      </label>
                      <select
                        id="tx-source"
                        name="source"
                        value={form.source}
                        onChange={(e) => handleSourceChange(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="">Sem conta/cartão vinculado</option>
                        {accounts.map((a) => (
                          <option key={`acc-${a.id}`} value={`acc:${a.id}`}>
                            Conta: {a.name}
                          </option>
                        ))}
                        {form.type === 'expense' &&
                          creditCards.map((c) => (
                            <option key={`card-${c.id}`} value={`card:${c.id}`}>
                              Cartão: {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Payment method & Status */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="tx-payment-method"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Forma de Pagamento
                  </label>
                  <select
                    id="tx-payment-method"
                    name="payment_method"
                    value={form.payment_method}
                    onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">Não informado</option>
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tx-status"
                    className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Status
                  </label>
                  <select
                    id="tx-status"
                    name="status"
                    value={form.status}
                    onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="pending">Pendente</option>
                    <option value="paid">
                      {form.type === 'income'
                        ? 'Recebido'
                        : form.type === 'transfer'
                        ? 'Efetivada'
                        : 'Pago'}
                    </option>
                  </select>
                </div>
              </div>

              {/* Condition */}
              {isEdit ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                  <span className="font-medium text-slate-500 dark:text-slate-400">Condição:</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300">
                    {item.condition === 'installment' && <Layers className="h-3 w-3" />}
                    {item.condition === 'recurring' && <Repeat className="h-3 w-3" />}
                    {CONDITION_LABELS[item.condition] || 'À vista'}
                    {item.installment_number && item.installment_total
                      ? ` (${item.installment_number} de ${item.installment_total})`
                      : ''}
                    {item.condition === 'recurring' && item.recurrence_frequency
                      ? ` • ${FREQUENCY_LABELS[item.recurrence_frequency] || item.recurrence_frequency}`
                      : ''}
                  </span>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Condição
                    </span>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
                      {TRANSACTION_CONDITIONS.map((cond) => (
                        <button
                          key={cond.value}
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, condition: cond.value }))}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                            form.condition === cond.value
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {cond.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Installment controls */}
                  {form.condition === 'installment' && (
                    <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="tx-installment-total"
                            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            Número de parcelas
                          </label>
                          <input
                            id="tx-installment-total"
                            name="installment_total"
                            type="number"
                            min="2"
                            max="120"
                            value={form.installment_total}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, installment_total: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>

                        <div>
                          <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            O valor informado é
                          </span>
                          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, amount_mode: 'installment' }))}
                              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                form.amount_mode === 'installment'
                                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Por parcela
                            </button>
                            <button
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, amount_mode: 'total' }))}
                              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                form.amount_mode === 'total'
                                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Total
                            </button>
                          </div>
                        </div>
                      </div>

                      {installmentPreview && (
                        <p className="rounded-lg bg-indigo-500/10 px-3 py-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                          Previsão: {installmentPreview}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Recurrence controls */}
                  {form.condition === 'recurring' && (
                    <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="tx-recurrence-freq"
                            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            Frequência
                          </label>
                          <select
                            id="tx-recurrence-freq"
                            name="recurrence_frequency"
                            value={form.recurrence_frequency}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, recurrence_frequency: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                          >
                            {RECURRENCE_FREQUENCIES.map((f) => (
                              <option key={f.value} value={f.value}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Gerar ocorrências por
                          </span>
                          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({ ...p, recurrence_limit_mode: 'horizon' }))
                              }
                              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                form.recurrence_limit_mode === 'horizon'
                                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Meses
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({ ...p, recurrence_limit_mode: 'count' }))
                              }
                              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                                form.recurrence_limit_mode === 'count'
                                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              Quantidade
                            </button>
                          </div>
                        </div>
                      </div>

                      {form.recurrence_frequency === 'custom_days' && (
                        <div>
                          <span className="mb-1.5 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Dias da semana
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {WEEKDAY_OPTIONS.map((wd) => {
                              const active = form.recurrence_weekdays.includes(wd.value);
                              return (
                                <button
                                  key={wd.value}
                                  type="button"
                                  onClick={() => toggleWeekday(wd.value)}
                                  title={wd.label}
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                    active
                                      ? 'bg-indigo-600 text-white'
                                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                  }`}
                                >
                                  {wd.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {form.recurrence_limit_mode === 'horizon' ? (
                        <div>
                          <label
                            htmlFor="tx-horizon-months"
                            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            Horizonte (meses, máx. 24)
                          </label>
                          <input
                            id="tx-horizon-months"
                            name="horizon_months"
                            type="number"
                            min="1"
                            max="24"
                            value={form.horizon_months}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, horizon_months: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor="tx-recurrence-count"
                            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                          >
                            Quantidade de ocorrências (2 a 120)
                          </label>
                          <input
                            id="tx-recurrence-count"
                            name="recurrence_count"
                            type="number"
                            min="2"
                            max="120"
                            value={form.recurrence_count}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, recurrence_count: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                {isEdit && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteClick}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Salvar Lançamento'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {showDeleteScope && (
        <DeleteScopeModal
          item={item}
          busy={deleting}
          onClose={() => setShowDeleteScope(false)}
          onConfirm={executeDelete}
        />
      )}
    </>
  );
}
