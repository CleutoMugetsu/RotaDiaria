import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  ArrowRight,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import FinanceAnalyticsPanel, { DeltaBadge } from '../components/FinanceAnalyticsPanel';
import {
  formatMonthLabel,
  getCurrentMonthString,
  shiftMonth,
} from '../lib/constants';

export default function FinanceOverviewPage({
  categories,
  accounts,
  refreshKey,
  onFinanceChanged,
  onNavigate,
}) {
  const { maskCurrency } = usePrivacy();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [summary, setSummary] = useState(null);
  const [budgetsData, setBudgetsData] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  const load = useCallback(async () => {
    try {
      setError('');
      const [sumRes, budRes, anaRes] = await Promise.all([
        api.getTransactionsSummary(month),
        api.getBudgets(month),
        api.getFinanceAnalytics(month),
      ]);
      setSummary(sumRes);
      setBudgetsData(budRes || null);
      setAnalyticsData(anaRes || null);
    } catch (err) {
      setError(err.message || 'Erro ao carregar o painel financeiro.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Resumo mensal, orçamentos por categoria, evolução e análises.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            onClick={() => onNavigate?.('transactions')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
          >
            Ver Lançamentos
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 4 Comparative KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Receita do Mês
            </span>
            <TrendingUp className="h-5 w-5 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {maskCurrency(summary?.income_total || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Recebido: {maskCurrency(summary?.income_paid || 0)}
          </p>
          {analyticsData?.kpi_comparison?.income && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.income.delta_percent} />
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Despesa do Mês
            </span>
            <TrendingDown className="h-5 w-5 text-red-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-600 dark:text-red-400">
            {maskCurrency(summary?.expense_total || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pago: {maskCurrency(summary?.expense_paid || 0)}
          </p>
          {analyticsData?.kpi_comparison?.expense && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.expense.delta_percent} invert />
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Balanço Previsto
            </span>
            <Scale className="h-5 w-5 text-indigo-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.projected_balance || 0) >= 0
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {maskCurrency(summary?.projected_balance || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Realizado: {maskCurrency(summary?.month_balance || 0)}
          </p>
          {analyticsData?.kpi_comparison?.projected && (
            <div className="mt-2">
              <DeltaBadge delta={analyticsData.kpi_comparison.projected.delta_percent} />
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Saldo Geral (Contas)
            </span>
            <Wallet className="h-5 w-5 text-amber-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              (summary?.accounts_total_balance || 0) >= 0
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {maskCurrency(summary?.accounts_total_balance || 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {accounts.length} conta(s) ativa(s)
          </p>
          {analyticsData?.kpi_comparison?.balance && (
            <div className="mt-2">
              <DeltaBadge
                delta={analyticsData.kpi_comparison.balance.delta_percent}
                suffix="bal. real."
              />
            </div>
          )}
        </div>
      </div>

      {/* Analytics & Budgets Panel */}
      <FinanceAnalyticsPanel
        month={month}
        categories={financeCategories}
        budgetsData={budgetsData}
        analytics={analyticsData}
        loading={loading}
        onChanged={async () => {
          await load();
          onFinanceChanged?.();
        }}
        onError={(msg) => setError(msg)}
      />
    </div>
  );
}
