import { useCallback, useEffect, useState } from 'react';
import {
  X,
  CreditCard,
  CheckCircle2,
  Clock,
  RotateCcw,
  AlertCircle,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import {
  buildInvoiceDueDate,
  formatDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCategoryIcon,
  getLocalDateString,
} from '../lib/constants';

export default function CardInvoiceModal({ card, period, accounts, onClose, onChanged }) {
  const { maskCurrency } = usePrivacy();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accountId, setAccountId] = useState(() => (accounts[0] ? String(accounts[0].id) : ''));
  const [paidAt, setPaidAt] = useState(getLocalDateString());
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const res = await api.getCardInvoice(card.id, period);
      setData(res);
    } catch (err) {
      setError(err.message || 'Erro ao carregar fatura.');
    } finally {
      setLoading(false);
    }
  }, [card.id, period]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const invoice = data?.invoice;
  const isPaid = invoice?.status === 'paid';
  const total = data?.total ?? card.current_invoice ?? 0;
  const dueDate = buildInvoiceDueDate(period, card.due_day);
  const relativeLabel = isPaid
    ? formatRelativeFinancialDate(invoice?.paid_at, 'paid')
    : formatRelativeFinancialDate(dueDate, 'due');

  async function handlePayInvoice() {
    if (!accountId) {
      setError('Selecione uma conta para debitar o pagamento da fatura.');
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      await api.payCardInvoice(card.id, period, {
        account_id: Number(accountId),
        paid_at: paidAt,
      });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao pagar fatura.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReopenInvoice() {
    if (!window.confirm('Reabrir esta fatura? O débito será desfeito e o limite voltará a ficar usado.')) {
      return;
    }
    try {
      setSubmitting(true);
      setError('');
      await api.reopenCardInvoice(card.id, period);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao reabrir fatura.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div
          className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800"
          style={{ borderTopWidth: '4px', borderTopColor: card.color }}
        >
          <div className="flex items-center gap-3">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${card.color}22`, color: card.color }}
            >
              <CreditCard className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">{card.name}</h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    isPaid
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {isPaid ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                  {isPaid ? 'Paga' : 'Aberta'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fatura de {formatMonthLabel(period)}
                {relativeLabel ? ` • ${relativeLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total da fatura
            </p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums text-purple-600 dark:text-purple-400">
              {maskCurrency(total)}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500 dark:text-slate-400">
            <p>Fecha dia {card.closing_day} • Vence dia {card.due_day}</p>
            {isPaid && invoice?.paid_account_name && (
              <p className="mt-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                Debitada em: {invoice.paid_account_name}
              </p>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Carregando lançamentos...</p>
          ) : (data?.transactions?.length || 0) === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhuma compra lançada para esta fatura.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800/80 dark:border-slate-800">
              {data.transactions.map((tx) => {
                const CatIcon = getCategoryIcon(tx.category_icon);
                const isIncome = tx.type === 'income';
                return (
                  <div key={tx.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: `${tx.category_color || '#64748b'}22`,
                          color: tx.category_color || '#64748b',
                        }}
                      >
                        <CatIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{tx.description}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Compra em {formatDate(tx.date)}
                          {tx.category_name ? ` • ${tx.category_name}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-bold tabular-nums ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {maskCurrency(tx.amount, { signed: isIncome, isIncome })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Fixed Footer */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
          {isPaid ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fatura quitada. Reabrir desfaz o débito na conta.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleReopenInvoice}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/70 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {submitting ? 'Processando...' : 'Reabrir Fatura'}
              </button>
            </div>
          ) : total > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="invoice-pay-account"
                    className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                  >
                    <Wallet className="h-3 w-3" />
                    Debitar da conta
                  </label>
                  <select
                    id="invoice-pay-account"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  >
                    {accounts.length === 0 && (
                      <option value="">Cadastre uma conta primeiro</option>
                    )}
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({maskCurrency(acc.current_balance)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="invoice-pay-date"
                    className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                  >
                    Data do pagamento
                  </label>
                  <input
                    id="invoice-pay-date"
                    type="date"
                    value={paidAt}
                    onChange={(e) => setPaidAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={submitting || accounts.length === 0}
                  onClick={handlePayInvoice}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? 'Pagando...' : `Pagar ${maskCurrency(total)}`}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Fechar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
