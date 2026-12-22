import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  Calendar,
  ArrowRight,
  Landmark,
  Receipt,
  CreditCard,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CardInvoiceModal from '../components/CardInvoiceModal';
import FinanceAnalyticsPanel, { DeltaBadge } from '../components/FinanceAnalyticsPanel';
import {
  ACCOUNT_TYPE_LABELS,
  buildInvoiceDueDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCurrentMonthString,
  getInitials,
  shiftMonth,
} from '../lib/constants';

export default function FinanceOverviewPage({
  categories,
  accounts,
  refreshKey,
  onFinanceChanged,
  onNavigate,
  onNavigateTransactions,
}) {
  const { maskCurrency } = usePrivacy();
  const [month, setMonth] = useState(getCurrentMonthString());
  const [summary, setSummary] = useState(null);
  const [budgetsData, setBudgetsData] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [cardsForMonth, setCardsForMonth] = useState([]);
  const [showExcludedAccounts, setShowExcludedAccounts] = useState(true);
  const [invoiceModalCard, setInvoiceModalCard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const financeCategories = useMemo(
    () => categories.filter((c) => c.type === 'finance' || c.type === 'both'),
    [categories]
  );

  const load = useCallback(async () => {
    try {
      setError('');
      const [sumRes, budRes, anaRes, cardsRes] = await Promise.all([
        api.getTransactionsSummary(month),
        api.getBudgets(month),
        api.getFinanceAnalytics(month),
        api.getCreditCards(month),
      ]);
      setSummary(sumRes);
      setBudgetsData(budRes || null);
      setAnalyticsData(anaRes || null);
      setCardsForMonth(cardsRes || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar o painel financeiro.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const excludedAccountsCount = useMemo(
    () => accounts.filter((a) => a.exclude_from_balance).length,
    [accounts]
  );

  const visibleAccounts = useMemo(() => {
    const list = showExcludedAccounts
      ? accounts
      : accounts.filter((a) => !a.exclude_from_balance);
    return list.slice(0, 5);
  }, [accounts, showExcludedAccounts]);

  const remainingAccountsCount = Math.max(
    0,
    (showExcludedAccounts ? accounts.length : accounts.length - excludedAccountsCount) -
      visibleAccounts.length
  );

  const kpiCards = [
    {
      key: 'income',
      label: 'Receitas',
      subtitle: 'Entradas do período',
      icon: ArrowDownRight,
      iconClass: 'text-emerald-500',
      valueClass: 'text-emerald-600 dark:text-emerald-400',
      value: summary?.income_total || 0,
      previous: analyticsData?.kpi_comparison?.income?.previous,
      delta: analyticsData?.kpi_comparison?.income?.delta_percent,
      invert: false,
      detail: `Recebido: ${maskCurrency(summary?.income_paid || 0)}`,
      onShortcut: () =>
        onNavigateTransactions?.({ month, type: 'income', search: '', source: '' }),
      shortcutLabel: 'Ver lançamentos de receitas',
    },
    {
      key: 'expense',
      label: 'Despesas',
      subtitle: 'Saídas do período',
      icon: ArrowUpRight,
      iconClass: 'text-red-500',
      valueClass: 'text-red-600 dark:text-red-400',
      value: summary?.expense_total || 0,
      previous: analyticsData?.kpi_comparison?.expense?.previous,
      delta: analyticsData?.kpi_comparison?.expense?.delta_percent,
      invert: true,
      detail: `Pago: ${maskCurrency(summary?.expense_paid || 0)}`,
      onShortcut: () =>
        onNavigateTransactions?.({ month, type: 'expense', search: '', source: '' }),
      shortcutLabel: 'Ver lançamentos de despesas',
    },
    {
      key: 'balance',
      label: 'Balanço',
      subtitle: 'Receitas menos despesas do período',
      icon: ArrowLeftRight,
      iconClass: 'text-amber-500',
      valueClass:
        (summary?.projected_balance || 0) >= 0
          ? 'text-indigo-600 dark:text-indigo-400'
          : 'text-red-600 dark:text-red-400',
      value: summary?.projected_balance || 0,
      previous: analyticsData?.kpi_comparison?.projected?.previous,
      delta: analyticsData?.kpi_comparison?.projected?.delta_percent,
      invert: false,
      detail: `Realizado: ${maskCurrency(summary?.month_balance || 0)}`,
      onShortcut: null,
    },
    {
      key: 'projected',
      label: 'Previsto',
      subtitle: 'Saldo geral das contas ativas',
      icon: Calendar,
      iconClass: 'text-sky-500',
      valueClass:
        (summary?.accounts_total_balance || 0) >= 0
          ? 'text-slate-900 dark:text-slate-100'
          : 'text-red-600 dark:text-red-400',
      value: summary?.accounts_total_balance || 0,
      previous: analyticsData?.kpi_comparison?.balance?.previous,
      delta: analyticsData?.kpi_comparison?.balance?.delta_percent,
      invert: false,
      detail: `${accounts.length} conta(s) ativa(s)`,
      onShortcut: () => onNavigate?.('accounts'),
      shortcutLabel: 'Gerenciar contas',
      deltaSuffix: 'bal. real.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financeiro</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Resumo mensal, contas, faturas, limites de cartões e análises.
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

      {/* 4 Faithful ContaSilva Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.key}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Icon className={`h-4 w-4 shrink-0 ${card.iconClass}`} />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {card.label}
                    </h2>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {card.subtitle}
                  </p>
                </div>

                {card.onShortcut && (
                  <button
                    type="button"
                    onClick={card.onShortcut}
                    aria-label={card.shortcutLabel}
                    title={card.shortcutLabel}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="my-3 h-px bg-slate-100 dark:bg-slate-800" />

              <p className={`text-2xl font-bold tabular-nums leading-none ${card.valueClass}`}>
                {maskCurrency(card.value)}
              </p>

              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {card.detail}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {card.previous !== undefined && card.previous !== null && (
                  <span className="tabular-nums">
                    <span className="opacity-70">vs </span>
                    {maskCurrency(card.previous)}
                  </span>
                )}
                {card.delta !== undefined && (
                  <DeltaBadge
                    delta={card.delta}
                    invert={card.invert}
                    suffix={card.deltaSuffix || ''}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Faithful ContaSilva Dashboard Widgets: Minhas Contas, Faturas & Limite dos Cartões */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Widget: Minhas Contas */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-indigo-500" />
              <div>
                <h2 className="text-sm font-semibold">Minhas contas</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Saldo atualizado das contas ativas
                </p>
              </div>
            </div>

            {excludedAccountsCount > 0 && (
              <button
                type="button"
                onClick={() => setShowExcludedAccounts((v) => !v)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                title={
                  showExcludedAccounts
                    ? 'Ocultar contas não consideradas'
                    : 'Mostrar contas não consideradas'
                }
                aria-label={
                  showExcludedAccounts
                    ? 'Ocultar contas não consideradas'
                    : 'Mostrar contas não consideradas'
                }
              >
                {showExcludedAccounts ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-950/60">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Saldo total
            </p>
            <p
              className={`mt-0.5 text-2xl font-bold tabular-nums ${
                (summary?.accounts_total_balance || 0) >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {maskCurrency(summary?.accounts_total_balance || 0)}
            </p>
          </div>

          {accounts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <Landmark className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Você ainda não adicionou nenhuma conta
              </p>
            </div>
          ) : visibleAccounts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <EyeOff className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                As contas não consideradas estão ocultas
              </p>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleAccounts.map((acc) => {
                const bal = Number(acc.current_balance) || 0;
                return (
                  <li
                    key={acc.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                        style={{ backgroundColor: acc.color || '#6366f1' }}
                      >
                        {getInitials(acc.name)}
                      </span>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateTransactions?.({
                              month,
                              source: `acc:${acc.id}`,
                              search: '',
                            })
                          }
                          className="block max-w-full truncate text-left text-sm font-semibold text-slate-900 transition hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {acc.name}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{ACCOUNT_TYPE_LABELS[acc.type] || acc.type}</span>
                          {acc.exclude_from_balance && (
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-700 dark:text-sky-300">
                              Não considerada
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-sm font-bold tabular-nums ${
                        bal < 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {maskCurrency(bal)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-auto border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate?.('accounts')}
              className="flex w-full items-center justify-between text-xs font-semibold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <span>
                {remainingAccountsCount > 0
                  ? `+${remainingAccountsCount} conta(s) não exibida(s)`
                  : 'Gerenciar contas'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Widget: Faturas */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-indigo-500" />
              <div>
                <h2 className="text-sm font-semibold">Faturas</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Resumo das faturas em {formatMonthLabel(month)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.('cards')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              Ver cartões
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {cardsForMonth.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <Receipt className="h-7 w-7 text-slate-400" />
              <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nenhuma fatura neste período
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Cadastre cartões para acompanhar faturas mensais.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
              {cardsForMonth.map((card) => {
                const isPaid = card.invoice_status === 'paid';
                const dueDate = buildInvoiceDueDate(month, card.due_day);
                const relDate = isPaid
                  ? formatRelativeFinancialDate(card.paid_at, 'paid')
                  : formatRelativeFinancialDate(dueDate, 'due');
                return (
                  <li
                    key={card.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: card.color || '#a855f7' }}
                      >
                        <CreditCard className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold">
                            {card.name}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              isPaid
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {isPaid ? 'Paga' : 'Aberta'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {relDate || `Vence dia ${String(card.due_day).padStart(2, '0')}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                        {maskCurrency(card.current_invoice || 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvoiceModalCard(card)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          !isPaid && (card.current_invoice || 0) > 0
                            ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                        }`}
                      >
                        {!isPaid && (card.current_invoice || 0) > 0 ? 'Pagar' : 'Ver'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-auto border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate?.('cards')}
              className="flex w-full items-center justify-between text-xs font-semibold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <span>Gerenciar cartões e faturas</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Widget: Limite dos Cartões (faithful WidgetLimiteCartoes.tsx) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-indigo-500" />
            <div>
              <h2 className="text-sm font-semibold">Limite dos Cartões</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Situação do limite usado e disponível
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('cards')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
          >
            Ver cartões
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        {cardsForMonth.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center dark:border-slate-700">
            <CreditCard className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Nenhum cartão cadastrado
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Cadastre seus cartões de crédito para acompanhar limites e faturas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cardsForMonth.map((card) => {
              const limit = Number(card.limit_amount) || 0;
              const used = Number(card.used_limit) || 0;
              const available = Number(card.available_limit) || Math.max(limit - used, 0);
              const percent =
                limit > 0 ? Math.min(Math.max((used / limit) * 100, 0), 100) : 0;
              const isOverLimitAlert = percent >= 80;

              return (
                <div
                  key={card.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-indigo-400/50 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: card.color || '#6366f1' }}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate text-sm font-semibold">{card.name}</span>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-bold tabular-nums ${
                        isOverLimitAlert
                          ? 'text-red-500'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {percent.toFixed(0)}%
                    </span>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-300 ${
                        isOverLimitAlert ? 'bg-red-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Usado:{' '}
                      <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                        {maskCurrency(used)}
                      </strong>
                    </span>
                    <span>
                      Disponível:{' '}
                      <strong
                        className={`tabular-nums ${
                          available <= 0
                            ? 'text-red-500'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {maskCurrency(available)}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Analytics & Budgets Panel (6-month chart, budgets, expenses by category, open installments) */}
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
    </div>
  );
}
