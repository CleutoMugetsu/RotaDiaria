import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Layers,
  Pencil,
  PieChart,
  Plus,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Minus,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from './CurrencyCalculatorInput';
import { usePrivacy } from '../context/PrivacyContext';
import {
  formatMonthLabel,
  getCategoryIcon,
  getInitials,
} from '../lib/constants';

const SHORT_MONTHS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function formatUntilMonth(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).slice(0, 10).split('-').map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return String(isoDate);
  const [y, m] = parts;
  return `Até ${SHORT_MONTHS[(m || 1) - 1]}/${y}`;
}

export function DeltaBadge({ delta, invert = false, suffix = 'vs. mês ant.' }) {
  if (delta === null || delta === undefined) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        Novo {suffix ? `• ${suffix}` : ''}
      </span>
    );
  }

  const num = Number(delta) || 0;
  if (num === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <Minus className="h-2.5 w-2.5" />
        0% {suffix}
      </span>
    );
  }

  const isPositive = num > 0;
  const isGood = invert ? !isPositive : isPositive;
  const formatted = `${isPositive ? '+' : ''}${num.toFixed(1).replace('.', ',')}%`;
  const Icon = isPositive ? TrendingUp : TrendingDown;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        isGood
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-red-500/15 text-red-700 dark:text-red-300'
      }`}
    >
      <Icon className="h-2.5 w-2.5" />
      {formatted} {suffix}
    </span>
  );
}

function EvolutionChart({ data = [] }) {
  const { maskCurrency, privacyMode } = usePrivacy();
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 620;
  const height = 240;
  const padTop = 20;
  const padRight = 16;
  const padBottom = 34;
  const padLeft = 64;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minVal, maxVal, ticks } = useMemo(() => {
    let hi = 0;
    let lo = 0;
    for (const item of data) {
      hi = Math.max(hi, Number(item.income) || 0, Number(item.expense) || 0, Number(item.balance) || 0);
      lo = Math.min(lo, Number(item.balance) || 0, 0);
    }
    if (hi === 0 && lo === 0) {
      hi = 1000;
    } else {
      hi = hi * 1.12;
      if (lo < 0) lo = lo * 1.12;
    }
    const steps = 4;
    const stepSize = (hi - lo) / steps;
    const tks = [];
    for (let i = 0; i <= steps; i += 1) {
      tks.push(lo + stepSize * i);
    }
    return { minVal: lo, maxVal: hi, ticks: tks };
  }, [data]);

  const scaleY = (val) => {
    const ratio = (val - minVal) / (maxVal - minVal || 1);
    return padTop + plotH - ratio * plotH;
  };

  const yZero = scaleY(0);
  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(22, Math.max(10, slotW * 0.24));

  const balancePoints = data.map((item, idx) => {
    const cx = padLeft + slotW * idx + slotW / 2;
    const cy = scaleY(Number(item.balance) || 0);
    return { x: cx, y: cy, item };
  });

  const balancePolyline = balancePoints.map((p) => `${p.x},${p.y}`).join(' ');
  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  const formatAxisTick = (val) => {
    if (privacyMode) return '••••';
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1).replace('.', ',')}k`;
    return `${sign}${Math.round(abs)}`;
  };

  return (
    <div className="space-y-3">
      {/* Legend + active tooltip readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Receita
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
            Despesa
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-indigo-500" />
            Balanço
          </span>
        </div>

        {hovered && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-950/80">
            <span className="font-bold text-slate-800 dark:text-slate-100">{hovered.label}:</span>
            <span className="text-emerald-600 dark:text-emerald-400">
              {maskCurrency(hovered.income)}
            </span>
            <span className="text-red-600 dark:text-red-400">
              {maskCurrency(hovered.expense)}
            </span>
            <span className="text-indigo-600 dark:text-indigo-400">
              Bal.: {maskCurrency(hovered.balance)}
            </span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[420px]"
          role="img"
          aria-label="Evolução dos últimos 6 meses"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal gridlines & Y ticks */}
          {ticks.map((tick, i) => {
            const y = scaleY(tick);
            const isZero = Math.abs(tick) < 0.01;
            return (
              <g key={`tick-${i}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className={
                    isZero
                      ? 'stroke-slate-400/70 dark:stroke-slate-600'
                      : 'stroke-slate-200 dark:stroke-slate-800'
                  }
                  strokeWidth={isZero ? 1.2 : 1}
                  strokeDasharray={isZero ? undefined : '4 4'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {formatAxisTick(tick)}
                </text>
              </g>
            );
          })}

          {/* Bars per month */}
          {data.map((item, idx) => {
            const centerX = padLeft + slotW * idx + slotW / 2;
            const incVal = Math.max(0, Number(item.income) || 0);
            const expVal = Math.max(0, Number(item.expense) || 0);
            const incTop = scaleY(incVal);
            const expTop = scaleY(expVal);
            const incH = Math.max(0, yZero - incTop);
            const expH = Math.max(0, yZero - expTop);
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={item.month}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
                className="cursor-pointer"
              >
                {/* Hover column highlight */}
                <rect
                  x={padLeft + slotW * idx + 4}
                  y={padTop}
                  width={Math.max(0, slotW - 8)}
                  height={plotH}
                  rx={8}
                  className={
                    isHovered
                      ? 'fill-indigo-500/10 dark:fill-indigo-500/15'
                      : 'fill-transparent'
                  }
                />

                {/* Income bar */}
                {incH > 0 && (
                  <rect
                    x={centerX - barW - 2}
                    y={incTop}
                    width={barW}
                    height={incH}
                    rx={4}
                    className="fill-emerald-500/85 transition-opacity hover:fill-emerald-500"
                  />
                )}

                {/* Expense bar */}
                {expH > 0 && (
                  <rect
                    x={centerX + 2}
                    y={expTop}
                    width={barW}
                    height={expH}
                    rx={4}
                    className="fill-red-500/85 transition-opacity hover:fill-red-500"
                  />
                )}

                {/* X-axis label */}
                <text
                  x={centerX}
                  y={height - 10}
                  textAnchor="middle"
                  className={
                    isHovered
                      ? 'fill-indigo-600 text-[11px] font-bold dark:fill-indigo-300'
                      : 'fill-slate-500 text-[11px] font-medium dark:fill-slate-400'
                  }
                >
                  {item.label}
                </text>
              </g>
            );
          })}

          {/* Balance trendline */}
          {balancePoints.length > 1 && (
            <polyline
              points={balancePolyline}
              fill="none"
              className="stroke-indigo-500"
              strokeWidth={2.2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {balancePoints.map((pt, idx) => (
            <circle
              key={`pt-${pt.item.month}`}
              cx={pt.x}
              cy={pt.y}
              r={hoveredIdx === idx ? 5 : 3.5}
              className="fill-indigo-500 stroke-white dark:stroke-slate-900"
              strokeWidth={1.5}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

function BudgetModal({ item, month, categories, onClose, onSaved }) {
  const isEdit = Boolean(item?.id);
  const [categoryId, setCategoryId] = useState(
    item?.category_id ? String(item.category_id) : categories[0] ? String(categories[0].id) : ''
  );
  const [amount, setAmount] = useState(
    item?.amount !== undefined ? String(item.amount) : ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const num = parseCurrencyInput(amount);
    if (!categoryId) {
      setError('Selecione uma categoria.');
      return;
    }
    if (amount === '' || !Number.isFinite(num) || num < 0) {
      setError('Informe um teto válido (maior ou igual a zero).');
      return;
    }
    try {
      setSaving(true);
      await api.upsertBudget({
        category_id: Number(categoryId),
        month,
        amount: num,
      });
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar orçamento.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold">
              {isEdit ? 'Editar Orçamento' : 'Definir Orçamento Mensal'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Referência: {formatMonthLabel(month)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="budget-category"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Categoria
            </label>
            <select
              id="budget-category"
              name="category_id"
              value={categoryId}
              disabled={isEdit}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Selecione...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="budget-amount"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Teto Mensal (R$)
            </label>
            <CurrencyCalculatorInput
              id="budget-amount"
              name="amount"
              value={amount}
              onChange={setAmount}
              placeholder="0,00 ou 500 + 250"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar Orçamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FinanceAnalyticsPanel({
  month,
  categories,
  budgetsData,
  analytics,
  loading,
  onChanged,
  onError,
}) {
  const { maskCurrency } = usePrivacy();
  const [budgetModal, setBudgetModal] = useState({ open: false, item: null });
  const [copying, setCopying] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');

  useEffect(() => {
    setCopyNotice('');
  }, [month]);

  const budgets = budgetsData?.budgets || [];
  const totals = budgetsData?.totals || {
    budget: 0,
    spent: 0,
    remaining: 0,
    percent_used: 0,
  };
  const evolution = analytics?.monthly_evolution || [];
  const expensesByCategory = analytics?.expenses_by_category || [];
  const openInstallments = analytics?.open_installments || [];

  async function handleCopyPrevious() {
    setCopyNotice('');
    try {
      setCopying(true);
      const res = await api.copyPreviousBudgets(month);
      if (res.copied_count > 0) {
        setCopyNotice(`${res.copied_count} orçamento(s) copiado(s) de ${formatMonthLabel(res.source_month)}.`);
        await onChanged?.();
      } else {
        setCopyNotice(`Nenhum novo orçamento para copiar de ${formatMonthLabel(res.source_month)}.`);
      }
    } catch (err) {
      onError?.(err.message || 'Erro ao copiar orçamentos do mês anterior.');
    } finally {
      setCopying(false);
    }
  }

  async function handleDeleteBudget(budget) {
    if (!window.confirm(`Remover o orçamento de "${budget.category_name}" em ${formatMonthLabel(month)}?`)) {
      return;
    }
    try {
      await api.deleteBudget(budget.id);
      await onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Erro ao excluir orçamento.');
    }
  }

  if (loading && !analytics && !budgetsData) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Carregando análises e orçamentos...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Monthly Budgets */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-indigo-500" />
              <h2 className="text-base font-semibold">Orçamentos Mensais por Categoria</h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {budgets.length > 0
                ? `Total: ${maskCurrency(totals.spent)} de ${maskCurrency(totals.budget)} (${totals.percent_used}%)`
                : `Defina tetos de gasto para ${formatMonthLabel(month)}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={copying}
              onClick={handleCopyPrevious}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5" />
              {copying ? 'Copiando...' : 'Copiar do mês anterior'}
            </button>
            <button
              type="button"
              onClick={() => setBudgetModal({ open: true, item: null })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Definir Orçamento
            </button>
          </div>
        </div>

        {copyNotice && (
          <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300">
            <span>{copyNotice}</span>
            <button
              type="button"
              onClick={() => setCopyNotice('')}
              className="rounded p-0.5 hover:bg-indigo-200/50 dark:hover:bg-indigo-800/50"
              aria-label="Fechar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {budgets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
            <Target className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
              Nenhum orçamento definido para {formatMonthLabel(month)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Defina metas por categoria ou copie do mês anterior em 1 clique.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {budgets.map((b) => {
              const CatIcon = getCategoryIcon(b.category_icon);
              const pctClamped = Math.min(100, Math.max(0, b.percent_used || 0));
              const isExceeded = b.status === 'exceeded';
              const isWarning = b.status === 'warning';
              const barClass = isExceeded
                ? 'bg-red-500'
                : isWarning
                ? 'bg-amber-500'
                : 'bg-emerald-500';
              const badgeClass = isExceeded
                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                : isWarning
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
              const StatusIcon = isExceeded || isWarning ? AlertTriangle : CheckCircle2;
              const statusLabel = isExceeded
                ? 'Estourado'
                : isWarning
                ? 'Atenção'
                : 'No limite';

              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: `${b.category_color}22`,
                          color: b.category_color,
                        }}
                      >
                        <CatIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{b.category_name}</p>
                        <span
                          className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                        >
                          <StatusIcon className="h-2.5 w-2.5" />
                          {statusLabel} • {b.percent_used}%
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setBudgetModal({ open: true, item: b })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        title="Editar orçamento"
                        aria-label={`Editar orçamento de ${b.category_name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBudget(b)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        title="Excluir orçamento"
                        aria-label={`Excluir orçamento de ${b.category_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between text-xs">
                    <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {maskCurrency(b.spent)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      de {maskCurrency(b.amount)}
                    </span>
                  </div>

                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${barClass}`}
                      style={{ width: `${pctClamped}%` }}
                    />
                  </div>

                  <p
                    className={`mt-2 text-[11px] font-medium ${
                      b.remaining < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {b.remaining < 0
                      ? `Excedeu ${maskCurrency(Math.abs(b.remaining))}`
                      : `Restam ${maskCurrency(b.remaining)}`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. 6-Month Evolution Chart */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-semibold">Evolução dos Últimos 6 Meses</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Receita × Despesa × Balanço (excluindo transferências e pagamentos internos de fatura).
          </p>
        </div>

        <EvolutionChart data={evolution} />
      </section>

      {/* 3 & 4. Expenses by Category + Open Installments */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Expenses by Category */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-rose-500" />
            <h2 className="text-base font-semibold">Despesas por Categoria</h2>
          </div>

          {expensesByCategory.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhuma despesa registrada em {formatMonthLabel(month)}.
            </p>
          ) : (
            <div className="space-y-3">
              {expensesByCategory.map((cat) => {
                const CatIcon = getCategoryIcon(cat.icon);
                const color = cat.color || '#64748b';
                return (
                  <div
                    key={`expcat-${cat.category_id ?? 'uncat'}`}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                          style={{ backgroundColor: `${color}22`, color }}
                        >
                          <CatIcon className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate text-sm font-semibold">{cat.name}</span>
                        <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {cat.percent_of_total}%
                        </span>
                      </div>
                      <span className="shrink-0 text-sm font-bold tabular-nums text-red-600 dark:text-red-400">
                        {maskCurrency(cat.total)}
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(2, cat.percent_of_total))}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Mês ant.: {maskCurrency(cat.previous_total)}</span>
                      <DeltaBadge delta={cat.delta_percent} invert suffix="" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Open Installments */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold">Parcelamentos em Aberto</h2>
          </div>

          {openInstallments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Nenhum parcelamento pendente no momento.
            </p>
          ) : (
            <div className="space-y-2.5">
              {openInstallments.map((inst) => (
                <div
                  key={inst.installment_group_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                      style={{
                        backgroundColor: `${inst.category_color || '#6366f1'}22`,
                        color: inst.category_color || '#6366f1',
                      }}
                    >
                      {getInitials(inst.description)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{inst.description}</p>
                        <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                          {inst.current_installment} de {inst.total_installments}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {inst.card_or_account_name} • {formatUntilMonth(inst.last_due_date)}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      Em aberto: {maskCurrency(inst.remaining_amount)} ({inst.remaining_count}x)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Parcela: {maskCurrency(inst.installment_amount)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {budgetModal.open && (
        <BudgetModal
          item={budgetModal.item}
          month={month}
          categories={categories}
          onClose={() => setBudgetModal({ open: false, item: null })}
          onSaved={async () => {
            setBudgetModal({ open: false, item: null });
            await onChanged?.();
          }}
        />
      )}
    </div>
  );
}
