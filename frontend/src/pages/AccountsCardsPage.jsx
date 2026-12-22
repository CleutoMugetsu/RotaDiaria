import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  Info,
  Landmark,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from '../components/CurrencyCalculatorInput';
import CardInvoiceModal from '../components/CardInvoiceModal';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  ConfirmDialog,
  DialogShell,
  EmptyState,
  Input,
  Label,
  Progress,
  Select,
  TabsList,
  TabsTrigger,
  Textarea,
} from '../components/ui/Primitives';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLOR_SWATCHES,
  DEFAULT_CARD_BRANDS,
  formatMonthLabel,
  getCurrentMonthString,
  getInitials,
  getLocalDateString,
  shiftMonth,
} from '../lib/constants';

const DAYS_IN_MONTH = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
const formatDay = (value) => String(value ?? '').padStart(2, '0');
const isInactiveStatus = (status) => String(status || '').toLowerCase() === 'inactive' || String(status || '').toLowerCase() === 'inativa' || String(status || '').toLowerCase() === 'inativo';

/* ---------- 1:1 port of account-card.tsx ---------- */
function AccountCard({
  account,
  onViewStatement,
  onEdit,
  onRemove,
  onTransfer,
}) {
  const { maskCurrency } = usePrivacy();
  const inactive = isInactiveStatus(account.status);
  const balance = Number(account.current_balance) || 0;
  const balanceColor =
    balance > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : balance < 0
      ? 'text-red-600 dark:text-red-400'
      : 'text-slate-900 dark:text-slate-100';

  const statusLabel = inactive ? 'Inativa' : 'Ativa';
  const accountTypeLabel = ACCOUNT_TYPE_LABELS[account.type] || account.type;

  const actions = [
    { label: 'editar', icon: Pencil, onClick: onEdit, variant: 'default' },
    { label: 'extrato', icon: FileText, onClick: onViewStatement, variant: 'default' },
    { label: 'transferir', icon: ArrowLeftRight, onClick: onTransfer, variant: 'default' },
    { label: 'remover', icon: Trash2, onClick: onRemove, variant: 'destructive' },
  ].filter((a) => typeof a.onClick === 'function');

  const tooltipLines = [];
  if (account.exclude_from_balance) {
    tooltipLines.push('Desconsiderado do saldo total: não entra no saldo geral.');
  }
  if (account.note) {
    tooltipLines.push(account.note);
  }

  return (
    <Card className="flex w-full flex-col p-6">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm ${
              inactive ? 'opacity-40 grayscale' : ''
            }`}
            style={{ backgroundColor: account.color || '#6366f1' }}
          >
            {getInitials(account.name)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate font-semibold text-slate-900 dark:text-slate-100">
                {account.name}
              </h3>
              {tooltipLines.length > 0 && (
                <span
                  className="shrink-0 cursor-help text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
                  title={tooltipLines.join('\n')}
                  aria-label="Informações da conta"
                >
                  <Info className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{statusLabel}</p>
          </div>
        </div>

        <p className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{accountTypeLabel}</p>
      </div>

      <CardContent className="flex flex-1 flex-col gap-2 px-0 pb-4 pt-5">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">Saldo</span>
          <span className={`text-2xl font-semibold tabular-nums ${balanceColor}`}>
            {maskCurrency(balance, { signed: balance !== 0, isIncome: balance > 0 })}
          </span>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap gap-4 p-0 text-sm">
        {actions.map(({ label, icon: Icon, onClick, variant }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className={`flex items-center gap-1 font-medium transition-opacity hover:opacity-80 ${
              variant === 'destructive'
                ? 'text-red-600 dark:text-red-400'
                : 'text-indigo-600 dark:text-indigo-400'
            }`}
            aria-label={`${label} conta`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </CardFooter>
    </Card>
  );
}

/* ---------- 1:1 port of account-dialog.tsx + account-form-fields.tsx ---------- */
function AccountDialog({ mode, open, onClose, account, onSaved }) {
  const isUpdate = mode === 'update';
  const [form, setForm] = useState({
    name: '',
    type: 'checking',
    status: 'active',
    initial_balance: '0',
    note: '',
    color: '#3b82f6',
    exclude_from_balance: false,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (isUpdate && account) {
      setForm({
        name: account.name || '',
        type: account.type || 'checking',
        status: isInactiveStatus(account.status) ? 'inactive' : 'active',
        initial_balance:
          account.initial_balance !== undefined ? String(account.initial_balance) : '0',
        note: account.note || '',
        color: account.color || '#3b82f6',
        exclude_from_balance: Boolean(account.exclude_from_balance),
      });
    } else {
      setForm({
        name: '',
        type: 'checking',
        status: 'active',
        initial_balance: '0',
        note: '',
        color: '#3b82f6',
        exclude_from_balance: false,
      });
    }
  }, [open, isUpdate, account]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Informe o nome da conta.');
      return;
    }

    try {
      setSaving(true);
      const parsedBalance = parseCurrencyInput(form.initial_balance || '0');
      const payload = {
        name: form.name.trim(),
        type: form.type,
        status: form.status,
        note: form.note.trim() || null,
        color: form.color,
        exclude_from_balance: Boolean(form.exclude_from_balance),
      };
      if (!isUpdate) {
        payload.initial_balance = Number.isFinite(parsedBalance) ? parsedBalance : 0;
        await api.createAccount(payload);
      } else {
        await api.updateAccount(account.id, payload);
      }
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Erro ao salvar conta.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogShell
      open={open}
      onClose={saving ? undefined : onClose}
      title={isUpdate ? 'Atualizar conta' : 'Nova conta'}
      description={
        isUpdate
          ? 'Atualize as informações da conta selecionada.'
          : 'Cadastre uma nova conta para organizar seus lançamentos.'
      }
      maxWidthClass="sm:max-w-xl"
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="account-name">Nome</Label>
            <Input
              id="account-name"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ex.: Nubank"
              required
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="account-type">Tipo de conta</Label>
            <Select
              id="account-type"
              value={form.type}
              onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="account-status">Status</Label>
            <Select
              id="account-status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="active">Ativa</option>
              <option value="inactive">Inativa</option>
            </Select>
          </div>

          {!isUpdate && (
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="account-initial-balance">Saldo inicial</Label>
              <CurrencyCalculatorInput
                id="account-initial-balance"
                name="initial_balance"
                value={form.initial_balance}
                onChange={(val) => setForm((p) => ({ ...p, initial_balance: val }))}
                placeholder="R$ 0,00"
                className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label>Cor da conta</Label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, color: swatch }))}
                  className={`h-7 w-7 rounded-full transition ${
                    form.color === swatch
                      ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                  aria-label={`Selecionar cor ${swatch}`}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="account-note">Anotação</Label>
            <Textarea
              id="account-note"
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Informações adicionais sobre a conta"
            />
          </div>

          <div className="flex flex-col gap-3 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                id="exclude-from-balance"
                type="checkbox"
                checked={Boolean(form.exclude_from_balance)}
                onChange={(e) =>
                  setForm((p) => ({ ...p, exclude_from_balance: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Desconsiderar do saldo total (útil para contas de investimento ou reserva)
              </span>
            </label>
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando...' : isUpdate ? 'Atualizar' : 'Salvar'}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

/* ---------- 1:1 port of transfer-dialog.tsx ---------- */
function TransferDialog({ open, onClose, accounts, fromAccount, onSaved }) {
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateString());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setToAccountId('');
    setAmount('');
    setDate(getLocalDateString());
  }, [open, fromAccount]);

  const availableAccounts = useMemo(
    () => accounts.filter((a) => a.id !== fromAccount?.id && !isInactiveStatus(a.status)),
    [accounts, fromAccount]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!toAccountId) {
      setError('Selecione a conta de destino.');
      return;
    }
    if (String(toAccountId) === String(fromAccount?.id)) {
      setError('Selecione uma conta de destino diferente da origem.');
      return;
    }
    const parsedAmount = parseCurrencyInput(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    try {
      setSaving(true);
      const destAcc = availableAccounts.find((a) => String(a.id) === String(toAccountId));
      await api.createTransaction({
        description: `Transferência: ${fromAccount.name} → ${destAcc?.name || 'Destino'}`,
        amount: parsedAmount,
        type: 'transfer',
        date,
        status: 'paid',
        account_id: fromAccount.id,
        transfer_account_id: Number(toAccountId),
        payment_method: 'bank_transfer',
        condition: 'spot',
      });
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Erro ao realizar transferência.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogShell
      open={open}
      onClose={saving ? undefined : onClose}
      title="Transferir entre contas"
      description="Registre uma transferência de valores entre suas contas."
      maxWidthClass="sm:max-w-xl"
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="transfer-date">Data da transferência</Label>
            <Input
              id="transfer-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="transfer-amount">Valor</Label>
            <CurrencyCalculatorInput
              id="transfer-amount"
              name="amount"
              value={amount}
              onChange={setAmount}
              placeholder="R$ 0,00"
              className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="from-account">Conta de origem</Label>
            <Select id="from-account" value={String(fromAccount?.id || '')} disabled>
              {fromAccount && <option value={String(fromAccount.id)}>{fromAccount.name}</option>}
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="to-account">Conta de destino</Label>
            {availableAccounts.length === 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                É necessário ter mais de uma conta cadastrada para realizar transferências.
              </div>
            ) : (
              <Select
                id="to-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
              >
                <option value="">Selecione a conta de destino</option>
                {availableAccounts.map((acc) => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving || availableAccounts.length === 0}>
            {saving ? 'Processando...' : 'Confirmar transferência'}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

/* ---------- 1:1 port of card-item.tsx ---------- */
function CardItem({ card, invoiceLabel, onEdit, onInvoice, onRemove }) {
  const { maskCurrency } = usePrivacy();
  const limit = Number(card.limit_amount) || 0;
  const used = Number(card.used_limit) || 0;
  const available =
    card.available_limit !== undefined ? Number(card.available_limit) : Math.max(limit - used, 0);
  const usagePercent = limit > 0 ? Math.min(Math.max((used / limit) * 100, 0), 100) : 0;
  const exceeded = usagePercent >= 100;
  const inactive = isInactiveStatus(card.status);
  const isCurrentInvoicePaid = card.invoice_status === 'paid';

  return (
    <Card className="flex w-full flex-col p-6">
      <CardHeader className="space-y-3 p-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-white shadow-sm ${
                inactive ? 'opacity-40 grayscale' : ''
              }`}
              style={{ backgroundColor: card.color || '#a855f7' }}
            >
              <CreditCard className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  {card.name}
                </h3>
                {card.note && (
                  <span
                    className="cursor-help text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
                    title={card.note}
                    aria-label="Observações do cartão"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <span className="text-xs tracking-wide text-slate-500 dark:text-slate-400">
                {inactive ? 'Inativo' : 'Ativo'}
              </span>
            </div>
          </div>

          <span className="shrink-0 py-1 text-sm font-medium text-slate-500 dark:text-slate-400">
            {card.brand || 'Mastercard'}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-indigo-500/10 px-3 py-4 text-sm text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <CalendarX2 className="h-4 w-4 text-indigo-500" aria-hidden />
            Fecha{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              dia {formatDay(card.closing_day)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 text-indigo-500" aria-hidden />
            Vence{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              dia {formatDay(card.due_day)}
            </span>
          </span>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4 px-0 py-5">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">{invoiceLabel}</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xl font-semibold tabular-nums text-sky-600 dark:text-sky-400">
              {maskCurrency(card.current_invoice || 0)}
            </span>
            {isCurrentInvoicePaid && <Badge variant="success">Paga</Badge>}
          </div>
        </div>

        <div className="flex w-full justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Limite total</span>
            <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {maskCurrency(limit)}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Limite utilizado</span>
            <span className="text-sm font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
              {maskCurrency(used)}
            </span>
          </div>

          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs text-slate-500 dark:text-slate-400">Limite disponível</span>
            <span className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {maskCurrency(available)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Progress
            value={usagePercent}
            className={`h-2.5 ${exceeded ? 'bg-red-500/20' : ''}`}
            indicatorClassName={exceeded ? 'bg-red-500' : ''}
            indicatorStyle={exceeded ? undefined : { backgroundColor: card.color || '#6366f1' }}
            aria-label={`${usagePercent.toFixed(0)}% do limite utilizado`}
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {usagePercent.toFixed(0)}% utilizado
          </span>
        </div>
      </CardContent>

      <CardFooter className="mt-auto flex flex-wrap gap-4 px-0 pb-0 pt-2 text-sm">
        <button
          type="button"
          onClick={onEdit}
          className="flex items-center gap-1 font-medium text-indigo-600 transition-opacity hover:opacity-80 dark:text-indigo-400"
        >
          <Pencil className="h-4 w-4" aria-hidden />
          editar
        </button>
        <button
          type="button"
          onClick={onInvoice}
          className="flex items-center gap-1 font-medium text-indigo-600 transition-opacity hover:opacity-80 dark:text-indigo-400"
        >
          <FileText className="h-4 w-4" aria-hidden />
          fatura
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="flex items-center gap-1 font-medium text-red-600 transition-opacity hover:opacity-80 dark:text-red-400"
        >
          <Trash2 className="h-4 w-4" aria-hidden />
          remover
        </button>
      </CardFooter>
    </Card>
  );
}

/* ---------- 1:1 port of card-dialog.tsx + card-form-fields.tsx ---------- */
function CardDialog({ mode, open, onClose, accounts, card, onSaved }) {
  const isUpdate = mode === 'update';
  const [form, setForm] = useState({
    name: '',
    brand: DEFAULT_CARD_BRANDS[0],
    status: 'active',
    closing_day: '01',
    due_day: '10',
    limit_amount: '',
    account_id: '',
    note: '',
    color: '#a855f7',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (isUpdate && card) {
      setForm({
        name: card.name || '',
        brand: card.brand || DEFAULT_CARD_BRANDS[0],
        status: isInactiveStatus(card.status) ? 'inactive' : 'active',
        closing_day: formatDay(card.closing_day || '01'),
        due_day: formatDay(card.due_day || '10'),
        limit_amount: card.limit_amount !== undefined ? String(card.limit_amount) : '',
        account_id: card.account_id ? String(card.account_id) : '',
        note: card.note || '',
        color: card.color || '#a855f7',
      });
    } else {
      setForm({
        name: '',
        brand: DEFAULT_CARD_BRANDS[0],
        status: 'active',
        closing_day: '01',
        due_day: '10',
        limit_amount: '',
        account_id: accounts[0]?.id ? String(accounts[0].id) : '',
        note: '',
        color: '#a855f7',
      });
    }
  }, [open, isUpdate, card, accounts]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Informe o nome do cartão.');
      return;
    }
    const parsedLimit = parseCurrencyInput(form.limit_amount);
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setError('Informe um limite maior que zero.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        brand: form.brand,
        status: form.status,
        closing_day: Number(form.closing_day),
        due_day: Number(form.due_day),
        limit_amount: parsedLimit,
        account_id: form.account_id ? Number(form.account_id) : null,
        note: form.note.trim() || null,
        color: form.color,
      };
      if (isUpdate) {
        await api.updateCreditCard(card.id, payload);
      } else {
        await api.createCreditCard(payload);
      }
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Erro ao salvar cartão.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogShell
      open={open}
      onClose={saving ? undefined : onClose}
      title={isUpdate ? 'Atualizar cartão' : 'Novo cartão'}
      description={
        isUpdate
          ? 'Atualize as informações do cartão selecionado.'
          : 'Inclua um novo cartão de crédito para acompanhar seus gastos.'
      }
      maxWidthClass="sm:max-w-lg"
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="card-name">Nome do cartão</Label>
            <Input
              id="card-name"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ex.: Nubank Platinum"
              required
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="card-brand">Bandeira</Label>
            <Select
              id="card-brand"
              value={form.brand}
              onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
            >
              {DEFAULT_CARD_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="card-status">Status</Label>
            <Select
              id="card-status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="active">Ativo</option>
              <option value="inactive">Inativo</option>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="card-limit">Limite</Label>
            <CurrencyCalculatorInput
              id="card-limit"
              name="limit_amount"
              value={form.limit_amount}
              onChange={(val) => setForm((p) => ({ ...p, limit_amount: val }))}
              placeholder="R$ 0,00"
              className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="card-closing-day">Dia de fechamento</Label>
            <Select
              id="card-closing-day"
              value={form.closing_day}
              onChange={(e) => setForm((p) => ({ ...p, closing_day: e.target.value }))}
            >
              {DAYS_IN_MONTH.map((day) => (
                <option key={day} value={day}>
                  Dia {day}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="card-due-day">Dia de vencimento</Label>
            <Select
              id="card-due-day"
              value={form.due_day}
              onChange={(e) => setForm((p) => ({ ...p, due_day: e.target.value }))}
            >
              {DAYS_IN_MONTH.map((day) => (
                <option key={day} value={day}>
                  Dia {day}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="card-account">Conta vinculada</Label>
            <Select
              id="card-account"
              value={form.account_id}
              onChange={(e) => setForm((p) => ({ ...p, account_id: e.target.value }))}
            >
              <option value="">
                {accounts.length === 0 ? 'Cadastre uma conta primeiro' : 'Nenhuma conta vinculada'}
              </option>
              {accounts.map((acc) => (
                <option key={acc.id} value={String(acc.id)}>
                  {acc.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label>Cor do cartão</Label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, color: swatch }))}
                  className={`h-7 w-7 rounded-full transition ${
                    form.color === swatch
                      ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                  aria-label={`Selecionar cor ${swatch}`}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="card-note">Anotação</Label>
            <Textarea
              id="card-note"
              value={form.note}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Observações sobre este cartão"
            />
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando...' : isUpdate ? 'Atualizar' : 'Salvar'}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

/* ---------- Main Page: 1:1 port of accounts-page.tsx & cards-page.tsx ---------- */
export default function AccountsCardsPage({
  view = 'accounts',
  accounts,
  refreshKey,
  focusMonth = null,
  onFinanceChanged,
  onNavigateTransactions,
}) {
  const [month, setMonth] = useState(getCurrentMonthString());
  const [cardsForMonth, setCardsForMonth] = useState([]);
  const [error, setError] = useState('');

  // Shared tabs state matching ContaSilva ("ativos" | "inativos")
  const [activeTab, setActiveTab] = useState('ativos');

  // Account dialogs
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [editAccount, setEditAccount] = useState(null);
  const [accountToRemove, setAccountToRemove] = useState(null);
  const [removingAccount, setRemovingAccount] = useState(false);
  const [transferFromAccount, setTransferFromAccount] = useState(null);

  // Card dialogs
  const [createCardOpen, setCreateCardOpen] = useState(false);
  const [editCard, setEditCard] = useState(null);
  const [cardToRemove, setCardToRemove] = useState(null);
  const [removingCard, setRemovingCard] = useState(false);
  const [invoiceModalCard, setInvoiceModalCard] = useState(null);

  useEffect(() => {
    setActiveTab('ativos');
  }, [view]);

  useEffect(() => {
    if (focusMonth?.month && /^\d{4}-\d{2}$/.test(focusMonth.month)) {
      setMonth(focusMonth.month);
    }
  }, [focusMonth]);

  const load = useCallback(async () => {
    try {
      setError('');
      const cardsRes = await api.getCreditCards(month);
      setCardsForMonth(Array.isArray(cardsRes) ? cardsRes : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar dados financeiros.');
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const sortByName = (list) =>
    [...list].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' })
    );

  const activeAccounts = useMemo(
    () => sortByName(accounts.filter((a) => !isInactiveStatus(a.status))),
    [accounts]
  );
  const inactiveAccounts = useMemo(
    () => sortByName(accounts.filter((a) => isInactiveStatus(a.status))),
    [accounts]
  );

  const activeCards = useMemo(
    () => sortByName(cardsForMonth.filter((c) => !isInactiveStatus(c.status))),
    [cardsForMonth]
  );
  const inactiveCards = useMemo(
    () => sortByName(cardsForMonth.filter((c) => isInactiveStatus(c.status))),
    [cardsForMonth]
  );

  async function confirmRemoveAccount() {
    if (!accountToRemove) return;
    try {
      setRemovingAccount(true);
      await api.deleteAccount(accountToRemove.id);
      setAccountToRemove(null);
      await load();
      onFinanceChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao remover conta.');
    } finally {
      setRemovingAccount(false);
    }
  }

  async function confirmRemoveCard() {
    if (!cardToRemove) return;
    try {
      setRemovingCard(true);
      await api.deleteCreditCard(cardToRemove.id);
      setCardToRemove(null);
      await load();
      onFinanceChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao remover cartão.');
    } finally {
      setRemovingCard(false);
    }
  }

  const renderAccountList = (list, isArchived) => {
    if (list.length === 0) {
      return (
        <Card className="flex min-h-[50vh] w-full items-center justify-center py-12">
          <EmptyState
            media={<Landmark className="h-6 w-6" />}
            title={isArchived ? 'Nenhuma conta inativa' : 'Nenhuma conta cadastrada'}
            description={
              isArchived
                ? 'As contas arquivadas aparecerão aqui.'
                : 'Cadastre sua primeira conta para começar a organizar os lançamentos.'
            }
          />
        </Card>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((account) => (
          <AccountCard
            key={account.id}
            account={account}
            onEdit={() => setEditAccount(account)}
            onRemove={() => setAccountToRemove(account)}
            onTransfer={() => setTransferFromAccount(account)}
            onViewStatement={() =>
              onNavigateTransactions?.({
                month,
                source: `acc:${account.id}`,
                search: '',
              })
            }
          />
        ))}
      </div>
    );
  };

  const renderCardList = (list, isArchived) => {
    if (list.length === 0) {
      return (
        <Card className="flex w-full items-center justify-center py-12">
          <EmptyState
            media={<CreditCard className="h-6 w-6" />}
            title={isArchived ? 'Nenhum cartão arquivado' : 'Nenhum cartão cadastrado'}
            description={
              isArchived
                ? 'Os cartões arquivados aparecerão aqui.'
                : 'Adicione seu primeiro cartão para acompanhar limites e faturas com mais controle.'
            }
          />
        </Card>
      );
    }

    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {list.map((card) => (
          <CardItem
            key={card.id}
            card={card}
            invoiceLabel={`Fatura de ${formatMonthLabel(month)}`}
            onEdit={() => setEditCard(card)}
            onInvoice={() => setInvoiceModalCard(card)}
            onRemove={() => setCardToRemove(card)}
          />
        ))}
      </div>
    );
  };

  return (
    <>
      {view === 'accounts' ? (
        <div className="flex w-full flex-col gap-6">
          <div className="flex">
            <Button onClick={() => setCreateAccountOpen(true)} className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              Nova conta
            </Button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="w-full">
            <TabsList>
              <TabsTrigger active={activeTab === 'ativos'} onClick={() => setActiveTab('ativos')}>
                Ativas
              </TabsTrigger>
              <TabsTrigger
                active={activeTab === 'inativas'}
                onClick={() => setActiveTab('inativas')}
              >
                Inativas
              </TabsTrigger>
            </TabsList>

            <div className="mt-4">
              {activeTab === 'ativos'
                ? renderAccountList(activeAccounts, false)
                : renderAccountList(inactiveAccounts, true)}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button onClick={() => setCreateCardOpen(true)} className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              Novo cartão
            </Button>

            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[138px] text-center text-sm font-semibold">
                {formatMonthLabel(month)}
              </span>
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Próximo mês"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="w-full">
            <TabsList>
              <TabsTrigger active={activeTab === 'ativos'} onClick={() => setActiveTab('ativos')}>
                Ativos
              </TabsTrigger>
              <TabsTrigger
                active={activeTab === 'inativas'}
                onClick={() => setActiveTab('inativas')}
              >
                Inativos
              </TabsTrigger>
            </TabsList>

            <div className="mt-4">
              {activeTab === 'ativos'
                ? renderCardList(activeCards, false)
                : renderCardList(inactiveCards, true)}
            </div>
          </div>
        </div>
      )}

      {/* Account Dialogs */}
      <AccountDialog
        mode="create"
        open={createAccountOpen}
        onClose={() => setCreateAccountOpen(false)}
        onSaved={async () => {
          await load();
          onFinanceChanged?.();
        }}
      />

      <AccountDialog
        mode="update"
        account={editAccount}
        open={Boolean(editAccount)}
        onClose={() => setEditAccount(null)}
        onSaved={async () => {
          await load();
          onFinanceChanged?.();
        }}
      />

      <ConfirmDialog
        open={Boolean(accountToRemove)}
        onClose={() => setAccountToRemove(null)}
        title={accountToRemove ? `Remover conta "${accountToRemove.name}"?` : 'Remover conta?'}
        description="Ao remover esta conta, todos os dados relacionados a ela serão perdidos."
        confirmLabel="Remover"
        pendingLabel="Removendo..."
        busy={removingAccount}
        onConfirm={confirmRemoveAccount}
      />

      <TransferDialog
        open={Boolean(transferFromAccount)}
        onClose={() => setTransferFromAccount(null)}
        accounts={accounts}
        fromAccount={transferFromAccount}
        onSaved={async () => {
          await load();
          onFinanceChanged?.();
        }}
      />

      {/* Card Dialogs */}
      <CardDialog
        mode="create"
        accounts={accounts}
        open={createCardOpen}
        onClose={() => setCreateCardOpen(false)}
        onSaved={async () => {
          await load();
          onFinanceChanged?.();
        }}
      />

      <CardDialog
        mode="update"
        accounts={accounts}
        card={editCard}
        open={Boolean(editCard)}
        onClose={() => setEditCard(null)}
        onSaved={async () => {
          await load();
          onFinanceChanged?.();
        }}
      />

      <ConfirmDialog
        open={Boolean(cardToRemove)}
        onClose={() => setCardToRemove(null)}
        title={cardToRemove ? `Remover cartão "${cardToRemove.name}"?` : 'Remover cartão?'}
        description="Ao remover este cartão, os registros relacionados a ele serão excluídos permanentemente."
        confirmLabel="Remover"
        pendingLabel="Removendo..."
        busy={removingCard}
        onConfirm={confirmRemoveCard}
      />

      {invoiceModalCard && (
        <CardInvoiceModal
          card={invoiceModalCard}
          period={month}
          accounts={accounts}
          onClose={() => setInvoiceModalCard(null)}
          onChanged={async () => {
            await load();
            onFinanceChanged?.();
          }}
        />
      )}
    </>
  );
}
