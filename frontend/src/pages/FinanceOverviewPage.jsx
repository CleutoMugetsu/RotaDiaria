import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CreditCard,
  Eye,
  EyeOff,
  Info,
  Landmark,
  Receipt,
  RefreshCw,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CardInvoiceModal from '../components/CardInvoiceModal';
import FinanceAnalyticsPanel, { DeltaBadge } from '../components/FinanceAnalyticsPanel';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  MonthNavigationCard,
  Progress,
  Separator,
  TabsList,
  TabsTrigger,
  WidgetCard,
} from '../components/ui/Primitives';
import {
  ACCOUNT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  buildInvoiceDueDate,
  formatDate,
  formatMonthLabel,
  formatRelativeFinancialDate,
  getCurrentMonthString,
  getInitials,
} from '../lib/constants';

const RECURRENCE_LABELS = {
  daily: 'Repete diariamente',
  weekly: 'Repete semanalmente',
  monthly: 'Repete mensalmente',
  custom_days: 'Dias específicos',
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function formatCurrentFullDate() {
  const str = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/* ---------- 1:1 port of payment-status-category-section.tsx ---------- */
function PaymentStatusCategorySection({ type, total = 0, confirmed = 0, pending = 0 }) {
  const { maskCurrency } = usePrivacy();
  const absTotal = Math.abs(Number(total) || 0);
  const absConfirmed = Math.abs(Number(confirmed) || 0);
  const pct = absTotal > 0 ? Math.min(100, (absConfirmed / absTotal) * 100) : 0;
  const isIncome = type === 'income';
  const TitleIcon = isIncome ? ArrowDown : ArrowUp;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
          <TitleIcon className="h-4 w-4 text-indigo-500" aria-hidden />
          {isIncome ? 'A receber' : 'A pagar'}
        </span>
        <span className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {Math.round(pct)}% {isIncome ? 'recebido' : 'pago'}
          </span>
          <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {maskCurrency(total)}
          </span>
        </span>
      </div>

      <Progress value={pct} className="h-2" indicatorClassName="bg-indigo-500" />

      <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-indigo-500" />
          <span className="font-medium tabular-nums">{maskCurrency(confirmed)}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isIncome ? 'recebidos' : 'pagos'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500/60" />
          <span className="font-medium tabular-nums">{maskCurrency(pending)}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isIncome ? 'a receber' : 'a pagar'}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- 1:1 port of metrics card info button ---------- */
function MetricsInfoButton({ helpTitle, helpLines }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="rounded-full p-0.5 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
        aria-label={helpTitle}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute left-0 top-6 z-40 w-64 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <p className="mb-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            {helpTitle}
          </p>
          <ul className="space-y-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            {helpLines.map((line, i) => (
              <li key={i}>• {line}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function FinanceOverviewPage({
  user,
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
  const [spendingTab, setSpendingTab] = useState('expenses'); // 'expenses' | 'establishments'
  const [paymentTab, setPaymentTab] = useState('conditions'); // 'conditions' | 'methods'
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
      setCardsForMonth(Array.isArray(cardsRes) ? cardsRes : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar o painel financeiro.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => String(a.status || 'active') !== 'inactive'),
    [accounts]
  );
  const excludedAccountsCount = useMemo(
    () => activeAccounts.filter((a) => a.exclude_from_balance).length,
    [activeAccounts]
  );
  const visibleAccounts = useMemo(() => {
    const list = showExcludedAccounts
      ? activeAccounts
      : activeAccounts.filter((a) => !a.exclude_from_balance);
    return list.slice(0, 5);
  }, [activeAccounts, showExcludedAccounts]);
  const remainingAccountsCount = Math.max(
    0,
    (showExcludedAccounts ? activeAccounts.length : activeAccounts.length - excludedAccountsCount) -
      visibleAccounts.length
  );

  const activeCards = useMemo(
    () => cardsForMonth.filter((c) => String(c.status || 'active') !== 'inactive'),
    [cardsForMonth]
  );

  const paymentStatus = analyticsData?.payment_status || {
    income: { total: summary?.income_total || 0, confirmed: summary?.income_paid || 0, pending: 0 },
    expenses: { total: summary?.expense_total || 0, confirmed: summary?.expense_paid || 0, pending: 0 },
  };
  const paymentConditions = analyticsData?.payment_conditions || [];
  const paymentMethods = analyticsData?.payment_methods || [];
  const recurringExpenses = analyticsData?.recurring_expenses || [];
  const topExpenses = analyticsData?.top_expenses || [];
  const topEstablishments = analyticsData?.top_establishments || [];

  const kpiCards = [
    {
      key: 'receitas',
      label: 'Receitas',
      subtitle: 'Entradas do período',
      icon: ArrowDownRight,
      iconClass: 'text-emerald-500',
      value: summary?.income_total || 0,
      previous: analyticsData?.kpi_comparison?.income?.previous ?? 0,
      delta: analyticsData?.kpi_comparison?.income?.delta_percent,
      invertTrend: false,
      onShortcut: () => onNavigateTransactions?.({ month, type: 'income', search: '', source: '' }),
      helpTitle: 'Como calculamos receitas',
      helpLines: [
        'Somamos os lançamentos do tipo Receita no período selecionado.',
        'Contas marcadas para desconsiderar do saldo total ficam fora.',
        'Transferências internas e pagamentos automáticos de fatura não entram.',
      ],
    },
    {
      key: 'despesas',
      label: 'Despesas',
      subtitle: 'Saídas do período',
      icon: ArrowUpRight,
      iconClass: 'text-red-500',
      value: summary?.expense_total || 0,
      previous: analyticsData?.kpi_comparison?.expense?.previous ?? 0,
      delta: analyticsData?.kpi_comparison?.expense?.delta_percent,
      invertTrend: true,
      onShortcut: () => onNavigateTransactions?.({ month, type: 'expense', search: '', source: '' }),
      helpTitle: 'Como calculamos despesas',
      helpLines: [
        'Somamos os lançamentos do tipo Despesa no período selecionado.',
        'Compras no cartão entram pela competência da fatura.',
        'Pagamentos internos de fatura e transferências não duplicam despesa.',
      ],
    },
    {
      key: 'balanco',
      label: 'Balanço',
      subtitle: 'Receitas menos despesas do período',
      icon: ArrowLeftRight,
      iconClass: 'text-amber-500',
      value: summary?.projected_balance || 0,
      previous: analyticsData?.kpi_comparison?.projected?.previous ?? 0,
      delta: analyticsData?.kpi_comparison?.projected?.delta_percent,
      invertTrend: false,
      onShortcut: null,
      helpTitle: 'Como calculamos o balanço',
      helpLines: [
        'Diferença entre receitas e despesas totais do período.',
        'Reflete tanto lançamentos pagos quanto pendentes.',
      ],
    },
    {
      key: 'previsto',
      label: 'Previsto',
      subtitle: 'Saldo geral das contas ativas',
      icon: Calendar,
      iconClass: 'text-sky-500',
      value: summary?.accounts_total_balance || 0,
      previous: analyticsData?.kpi_comparison?.balance?.previous ?? 0,
      delta: analyticsData?.kpi_comparison?.balance?.delta_percent,
      invertTrend: false,
      onShortcut: () => onNavigate?.('accounts'),
      helpTitle: 'Como calculamos o saldo geral',
      helpLines: [
        'Soma o saldo real de todas as contas consideradas no saldo total.',
        'Inclui saldo inicial, receitas pagas, despesas pagas e transferências.',
      ],
    },
  ];

  const isStatusEmpty =
    (paymentStatus.income?.total || 0) === 0 && (paymentStatus.expenses?.total || 0) === 0;

  return (
    <main className="flex flex-col gap-4">
      {/* 1:1 dashboard-welcome.tsx */}
      <section className="space-y-1 py-2">
        <h1 className="text-xl font-semibold tracking-tight">
          <span className="text-slate-500 dark:text-slate-400">{getGreeting()},</span>{' '}
          {user?.name?.trim() || 'Administrador'}
        </h1>
        <h2 className="text-sm text-slate-500 dark:text-slate-400">{formatCurrentFullDate()}</h2>
      </section>

      {/* 1:1 month-navigation.tsx */}
      <MonthNavigationCard month={month} onChange={setMonth} />

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 1:1 dashboard-metrics-cards.tsx */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.key} className="gap-2 overflow-hidden py-5">
              <CardHeader className="gap-1 px-5 pt-0">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
                    <Icon className={`h-4 w-4 ${card.iconClass}`} aria-hidden />
                    {card.label}
                    <MetricsInfoButton helpTitle={card.helpTitle} helpLines={card.helpLines} />
                  </CardTitle>
                  {card.onShortcut && (
                    <button
                      type="button"
                      onClick={card.onShortcut}
                      aria-label={`Ver lançamentos de ${card.label.toLowerCase()}`}
                      className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                    >
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <CardDescription className="text-xs tracking-tight">{card.subtitle}</CardDescription>
                <Separator className="mt-1" />
              </CardHeader>

              <CardContent className="flex flex-col px-5 pb-0 pt-2">
                <div className="flex flex-col gap-2">
                  <span className="text-2xl font-bold leading-none tabular-nums">
                    {maskCurrency(card.value)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="opacity-70">vs</span>
                    <span className="tabular-nums">{maskCurrency(card.previous)}</span>
                    <DeltaBadge delta={card.delta} invert={card.invertTrend} suffix="" />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 1:1 ContaSilva Widget Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Widget: Minhas contas (my-accounts-widget.tsx) */}
        <WidgetCard
          title="Minhas contas"
          subtitle="Saldo atualizado das contas ativas"
          icon={<BarChart3 className="h-4 w-4" />}
          action={
            excludedAccountsCount > 0 ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-400"
                onClick={() => setShowExcludedAccounts((v) => !v)}
                title={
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
              </Button>
            ) : null
          }
        >
          <div className="space-y-1 py-1">
            <p className="text-sm text-slate-500 dark:text-slate-400">Saldo total</p>
            <p className="text-2xl font-semibold tabular-nums">
              {maskCurrency(summary?.accounts_total_balance || 0)}
            </p>
          </div>

          {activeAccounts.length === 0 ? (
            <EmptyState
              media={<Landmark className="h-6 w-6" />}
              title="Você ainda não adicionou nenhuma conta"
              description="Cadastre suas contas bancárias para acompanhar os saldos e movimentações."
            />
          ) : visibleAccounts.length === 0 ? (
            <EmptyState
              media={<EyeOff className="h-6 w-6" />}
              title="As contas não consideradas estão ocultas"
              description="Use o botão no topo do widget para mostrá-las novamente."
            />
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-slate-100 dark:divide-slate-800/70">
              {visibleAccounts.map((acc) => {
                const bal = Number(acc.current_balance) || 0;
                return (
                  <li key={acc.id} className="flex min-h-[3.25rem] items-center justify-between gap-2 py-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: acc.color || '#6366f1' }}
                      >
                        {getInitials(acc.name)}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateTransactions?.({ month, source: `acc:${acc.id}`, search: '' })
                          }
                          className="inline-flex max-w-full items-center truncate text-sm font-medium hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
                        >
                          {acc.name}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="truncate">{ACCOUNT_TYPE_LABELS[acc.type] || acc.type}</span>
                          {acc.exclude_from_balance && (
                            <Badge variant="info" className="py-0 text-[10px] font-normal">
                              Não considerada
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-medium tabular-nums ${
                        bal < 0 ? 'text-red-600 dark:text-red-400' : ''
                      }`}
                    >
                      {maskCurrency(bal)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <CardFooter className="mt-auto border-t border-slate-200/60 px-0 pb-0 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate?.('accounts')}
              className="inline-flex w-full items-center justify-between text-xs font-medium text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <span>
                {remainingAccountsCount > 0
                  ? `+${remainingAccountsCount} contas não exibidas`
                  : 'Gerenciar contas'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </CardFooter>
        </WidgetCard>

        {/* Widget: Faturas (invoices-widget.tsx) */}
        <WidgetCard
          title="Faturas"
          subtitle="Resumo das faturas do período"
          icon={<Receipt className="h-4 w-4" />}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('cards')}
              className="inline-flex items-center gap-1 text-xs text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              Ver cartões
              <ArrowRight className="h-3 w-3" />
            </button>
          }
        >
          {activeCards.length === 0 ? (
            <EmptyState
              media={<Receipt className="h-6 w-6" />}
              title="Nenhuma fatura neste período"
              description="Cadastre cartões para acompanhar faturas mensais."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800/70">
              {activeCards.map((card) => {
                const isPaid = card.invoice_status === 'paid';
                const dueDate = buildInvoiceDueDate(month, card.due_day);
                const relDate = isPaid
                  ? formatRelativeFinancialDate(card.paid_at, 'paid')
                  : formatRelativeFinancialDate(dueDate, 'due');
                return (
                  <li key={card.id} className="flex min-h-[3.5rem] items-center justify-between gap-2 py-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: card.color || '#a855f7' }}
                      >
                        <CreditCard className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{card.name}</span>
                          <Badge variant={isPaid ? 'success' : 'warning'} className="py-0 text-[10px]">
                            {isPaid ? 'Paga' : 'Aberta'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {relDate || `Vence dia ${String(card.due_day).padStart(2, '0')}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                        {maskCurrency(card.current_invoice || 0)}
                      </span>
                      <Button
                        size="sm"
                        variant={!isPaid && (card.current_invoice || 0) > 0 ? 'default' : 'outline'}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setInvoiceModalCard(card)}
                      >
                        {!isPaid && (card.current_invoice || 0) > 0 ? 'Pagar' : 'Ver'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </WidgetCard>

        {/* Widget: Limite dos Cartões (WidgetLimiteCartoes.tsx) */}
        <WidgetCard
          title="Limite dos Cartões"
          subtitle="Situação do limite usado e disponível"
          icon={<CreditCard className="h-4 w-4" />}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('cards')}
              className="inline-flex items-center gap-1 text-xs text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              Ver cartões
              <ArrowRight className="h-3 w-3" />
            </button>
          }
        >
          {activeCards.length === 0 ? (
            <EmptyState
              media={<CreditCard className="h-6 w-6" />}
              title="Nenhum cartão cadastrado"
              description="Cadastre seus cartões de crédito para acompanhar limites e faturas."
            />
          ) : (
            <div className="flex-1 space-y-3 py-1">
              {activeCards.map((card) => {
                const limit = Number(card.limit_amount) || 0;
                const used = Number(card.used_limit) || 0;
                const available = Number(card.available_limit) || Math.max(limit - used, 0);
                const percent = limit > 0 ? Math.min(Math.max((used / limit) * 100, 0), 100) : 0;
                const isAlert = percent >= 80;
                return (
                  <div
                    key={card.id}
                    className="space-y-2 rounded-lg border border-slate-200/70 bg-slate-50/60 p-3 transition hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white"
                          style={{ backgroundColor: card.color || '#6366f1' }}
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate text-sm font-medium">{card.name}</span>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-semibold tabular-nums ${
                          isAlert ? 'text-red-500' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {percent.toFixed(0)}%
                      </span>
                    </div>

                    <Progress
                      value={percent}
                      className="h-2.5"
                      indicatorClassName={isAlert ? 'bg-red-500' : 'bg-indigo-500'}
                    />

                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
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

          <CardFooter className="mt-auto border-t border-slate-200/60 px-0 pb-0 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate?.('cards')}
              className="flex w-full items-center justify-between text-xs text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <span>Gerenciar cartões e limites</span>
              <span>→</span>
            </button>
          </CardFooter>
        </WidgetCard>

        {/* Widget: Status de pagamento (payment-status-widget-view.tsx) */}
        <WidgetCard
          title="Status de pagamento"
          subtitle="Valores confirmados e pendentes"
          icon={<Wallet className="h-4 w-4" />}
        >
          {isStatusEmpty ? (
            <EmptyState
              media={<Wallet className="h-6 w-6" />}
              title="Nenhum valor a receber ou pagar no período"
              description="Registre lançamentos para visualizar os valores confirmados e pendentes."
            />
          ) : (
            <div className="space-y-6 py-2">
              <PaymentStatusCategorySection
                type="income"
                total={paymentStatus.income?.total}
                confirmed={paymentStatus.income?.confirmed}
                pending={paymentStatus.income?.pending}
              />
              <Separator />
              <PaymentStatusCategorySection
                type="expenses"
                total={paymentStatus.expenses?.total}
                confirmed={paymentStatus.expenses?.confirmed}
                pending={paymentStatus.expenses?.pending}
              />
            </div>
          )}
        </WidgetCard>

        {/* Widget: Panorama de gastos (spending-overview-widget.tsx) */}
        <WidgetCard
          title="Panorama de gastos"
          subtitle="Principais despesas e frequência por local"
          icon={<TrendingUp className="h-4 w-4" />}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger
              active={spendingTab === 'expenses'}
              onClick={() => setSpendingTab('expenses')}
              className="gap-1 text-xs"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Top gastos
            </TabsTrigger>
            <TabsTrigger
              active={spendingTab === 'establishments'}
              onClick={() => setSpendingTab('establishments')}
              className="gap-1 text-xs"
            >
              <Store className="h-3.5 w-3.5" />
              Estabelecimentos
            </TabsTrigger>
          </TabsList>

          <div className="mt-3 flex-1">
            {spendingTab === 'expenses' ? (
              topExpenses.length === 0 ? (
                <EmptyState
                  media={<TrendingUp className="h-6 w-6" />}
                  title="Nenhuma despesa encontrada"
                  description="Quando houver despesas registradas, elas aparecerão aqui."
                />
              ) : (
                <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800/70">
                  {topExpenses.map((exp, idx) => (
                    <div key={exp.id} className="flex min-h-[3.25rem] items-center justify-between gap-2 py-1.5">
                      <span className="w-4 shrink-0 text-xs font-medium text-slate-400">
                        {idx + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                          style={{
                            backgroundColor: `${exp.category_color || '#6366f1'}22`,
                            color: exp.category_color || '#6366f1',
                          }}
                        >
                          {getInitials(exp.description)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{exp.description}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDate(exp.date)}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-medium tabular-nums">
                        {maskCurrency(exp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : topEstablishments.length === 0 ? (
              <EmptyState
                media={<Store className="h-6 w-6" />}
                title="Nenhum estabelecimento encontrado"
                description="Quando houver despesas registradas, elas aparecerão aqui."
              />
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800/70">
                {topEstablishments.map((est, idx) => (
                  <div key={`${est.name}-${idx}`} className="flex min-h-[3.25rem] items-center justify-between gap-2 py-1.5">
                    <span className="w-4 shrink-0 text-xs font-medium text-slate-400">
                      {idx + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                        {getInitials(est.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{est.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {est.occurrences === 1
                            ? '1 lançamento'
                            : `${est.occurrences} lançamentos`}{' '}
                          · total acumulado
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums">
                      {maskCurrency(est.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </WidgetCard>

        {/* Widget: Distribuição de despesas (payment-overview-widget.tsx) */}
        <WidgetCard
          title="Distribuição de despesas"
          subtitle="Por condição e forma de pagamento"
          icon={<Wallet className="h-4 w-4" />}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger
              active={paymentTab === 'conditions'}
              onClick={() => setPaymentTab('conditions')}
              className="text-xs"
            >
              Condições
            </TabsTrigger>
            <TabsTrigger
              active={paymentTab === 'methods'}
              onClick={() => setPaymentTab('methods')}
              className="text-xs"
            >
              Formas de pagamento
            </TabsTrigger>
          </TabsList>

          <div className="mt-3 flex-1">
            {paymentTab === 'conditions' ? (
              paymentConditions.length === 0 ? (
                <EmptyState
                  media={<Wallet className="h-6 w-6" />}
                  title="Sem dados no período"
                  description="Registre despesas para ver a distribuição por condição."
                />
              ) : (
                <ul className="space-y-3">
                  {paymentConditions.map((item, idx) => (
                    <li key={item.condition} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="w-4 text-xs text-slate-400">{idx + 1}</span>
                          <span className="truncate font-medium">{item.label}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            ({item.count})
                          </span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums">
                          {maskCurrency(item.total)}{' '}
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            ({item.percentage.toFixed(0)}%)
                          </span>
                        </span>
                      </div>
                      <Progress value={item.percentage} className="h-1.5" />
                    </li>
                  ))}
                </ul>
              )
            ) : paymentMethods.length === 0 ? (
              <EmptyState
                media={<Wallet className="h-6 w-6" />}
                title="Sem dados no período"
                description="Registre despesas para ver a distribuição por forma de pagamento."
              />
            ) : (
              <ul className="space-y-3">
                {paymentMethods.map((item, idx) => (
                  <li key={item.payment_method} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="w-4 text-xs text-slate-400">{idx + 1}</span>
                        <span className="truncate font-medium">{item.label}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          ({item.count})
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {maskCurrency(item.total)}{' '}
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          ({item.percentage.toFixed(0)}%)
                        </span>
                      </span>
                    </div>
                    <Progress value={item.percentage} className="h-1.5" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </WidgetCard>
      </div>

      {/* Widget: Despesas recorrentes (recurring-expenses-widget.tsx) */}
      <WidgetCard
        title="Despesas recorrentes"
        subtitle={`Despesas recorrentes de ${formatMonthLabel(month)}`}
        icon={<RefreshCw className="h-4 w-4" />}
      >
        {recurringExpenses.length === 0 ? (
          <EmptyState
            media={<RefreshCw className="h-6 w-6" />}
            title="Nenhuma despesa recorrente encontrada"
            description="Lançamentos recorrentes aparecerão aqui conforme forem registrados."
          />
        ) : (
          <div className="grid grid-cols-1 gap-x-8 divide-y divide-slate-100 dark:divide-slate-800/70 md:grid-cols-2">
            {recurringExpenses.map((exp) => (
              <div key={exp.id} className="flex min-h-[3.25rem] items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                    style={{
                      backgroundColor: `${exp.category_color || '#6366f1'}22`,
                      color: exp.category_color || '#6366f1',
                    }}
                  >
                    {getInitials(exp.description)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{exp.description}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {PAYMENT_METHOD_LABELS[exp.payment_method] || '—'} ·{' '}
                      {RECURRENCE_LABELS[exp.recurrence_frequency] || 'Repete mensalmente'}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {maskCurrency(exp.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </WidgetCard>

      {/* Remaining ContaSilva Widgets (6-month chart, budgets, expenses by category, open installments) */}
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
    </main>
  );
}
