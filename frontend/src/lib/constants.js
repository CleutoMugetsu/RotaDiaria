import {
  Home,
  Briefcase,
  Sparkles,
  CalendarHeart,
  Wallet,
  Tag,
  Heart,
  Car,
  BookOpen,
  Dumbbell,
  ShoppingCart,
  Wrench,
  TrendingUp,
  Utensils,
  CreditCard,
  Landmark,
  PiggyBank,
  Banknote,
} from 'lucide-react';

export const PRIORITIES = {
  1: {
    value: 1,
    label: 'Muito Baixa',
    short: 'M. Baixa',
    dot: 'bg-slate-400',
    badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  2: {
    value: 2,
    label: 'Baixa',
    short: 'Baixa',
    dot: 'bg-sky-500',
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
  },
  3: {
    value: 3,
    label: 'Média',
    short: 'Média',
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  },
  4: {
    value: 4,
    label: 'Alta',
    short: 'Alta',
    dot: 'bg-orange-500',
    badge: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
  },
  5: {
    value: 5,
    label: 'Urgente',
    short: 'Urgente',
    dot: 'bg-red-500',
    badge: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800/80',
  },
};

export const PRIORITY_LIST = [5, 4, 3, 2, 1].map((v) => PRIORITIES[v]);

export const STATUSES = {
  open: {
    value: 'open',
    label: 'Aberto',
    badge: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
    columnAccent: 'border-t-blue-500',
  },
  in_progress: {
    value: 'in_progress',
    label: 'Em Andamento',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70',
    columnAccent: 'border-t-indigo-500',
  },
  waiting: {
    value: 'waiting',
    label: 'Aguardando',
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    columnAccent: 'border-t-amber-500',
  },
  done: {
    value: 'done',
    label: 'Concluído',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    columnAccent: 'border-t-emerald-500',
  },
};

export const STATUS_LIST = [
  STATUSES.open,
  STATUSES.in_progress,
  STATUSES.waiting,
  STATUSES.done,
];

export const TASK_TYPES = {
  ticket: { value: 'ticket', label: 'Chamado' },
  event: { value: 'event', label: 'Data Importante' },
  payment: { value: 'payment', label: 'Pagamento' },
};

export const TIMES_OF_DAY = [
  { value: 'manhã', label: 'Manhã', range: '05h – 12h' },
  { value: 'tarde', label: 'Tarde', range: '12h – 18h' },
  { value: 'noite', label: 'Noite', range: '18h – 00h' },
  { value: 'qualquer', label: 'Qualquer horário', range: 'Flexível' },
];

export const TIME_LABEL_MAP = Object.fromEntries(TIMES_OF_DAY.map((t) => [t.value, t.label]));

export const ACCOUNT_TYPES = [
  { value: 'checking', label: 'Conta Corrente', icon: Landmark },
  { value: 'savings', label: 'Conta Poupança', icon: PiggyBank },
  { value: 'digital_wallet', label: 'Carteira Digital', icon: Wallet },
  { value: 'investment', label: 'Conta Investimento', icon: TrendingUp },
  { value: 'cash', label: 'Dinheiro', icon: Banknote },
  { value: 'prepaid', label: 'Pré-Pago | VR/VA', icon: CreditCard },
  { value: 'other', label: 'Outros', icon: Tag },
];

export const ACCOUNT_TYPE_LABELS = Object.fromEntries(
  ACCOUNT_TYPES.map((a) => [a.value, a.label])
);

export const DEFAULT_CARD_BRANDS = [
  'Mastercard',
  'Visa',
  'Elo',
  'American Express',
  'Hipercard',
  'Outros',
];

export const CATEGORY_TYPES = [
  { value: 'both', label: 'Ambos (Geral)' },
  { value: 'task', label: 'Chamados e Rotinas' },
  { value: 'finance', label: 'Financeiro' },
];

export const CATEGORY_TYPE_LABELS = Object.fromEntries(
  CATEGORY_TYPES.map((c) => [c.value, c.label])
);

export const ICON_MAP = {
  Home,
  Briefcase,
  Sparkles,
  CalendarHeart,
  Wallet,
  Tag,
  Heart,
  Car,
  BookOpen,
  Dumbbell,
  ShoppingCart,
  Wrench,
  TrendingUp,
  Utensils,
  CreditCard,
  Landmark,
  PiggyBank,
  Banknote,
};

export const AVAILABLE_ICON_NAMES = Object.keys(ICON_MAP);

export const CATEGORY_COLOR_SWATCHES = [
  '#10b981',
  '#3b82f6',
  '#06b6d4',
  '#a855f7',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#6366f1',
  '#84cc16',
  '#64748b',
];

export function getCategoryIcon(iconName) {
  return ICON_MAP[iconName] || Tag;
}

export function getCategoryMeta(categories, name) {
  return (
    categories.find((c) => c.name === name) || {
      name: name || 'Geral',
      color: '#64748b',
      icon: 'Tag',
    }
  );
}

export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthString(date = new Date()) {
  return getLocalDateString(date).slice(0, 7);
}

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
}

export function formatDate(iso) {
  if (!iso) return 'Sem prazo';
  const datePart = String(iso).slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const datePart = String(iso).slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function formatMonthLabel(monthStr) {
  const [year, month] = monthStr.split('-').map(Number);
  const dt = new Date(year, month - 1, 1);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(dt);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function shiftMonth(monthStr, delta) {
  const [year, month] = monthStr.split('-').map(Number);
  const dt = new Date(year, month - 1 + delta, 1);
  return getCurrentMonthString(dt);
}

export function isOverdue(dueDate, status) {
  if (!dueDate || status === 'done') return false;
  const datePart = String(dueDate).slice(0, 10);
  return datePart < getLocalDateString();
}

export function isPaymentCategoryOrType(category, type) {
  return category === 'Pagamentos' || type === 'payment';
}

export function buildInvoiceDueDate(period, dueDay) {
  if (!period || !/^\d{4}-\d{2}$/.test(String(period))) return null;
  const [y, m] = String(period).split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const desired = Number.parseInt(dueDay, 10);
  if (Number.isNaN(desired) || desired < 1) return null;
  const clamped = Math.min(desired, daysInMonth);
  return `${y}-${String(m).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
}

export function formatRelativeFinancialDate(isoDate, context = 'due') {
  if (!isoDate) return null;
  const datePart = String(isoDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return formatDate(isoDate);

  const [ty, tm, td] = getLocalDateString().split('-').map(Number);
  const [y, m, d] = datePart.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const targetUtc = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((targetUtc - todayUtc) / 86400000);

  if (context === 'due') {
    if (diffDays === 0) return 'Vence hoje';
    if (diffDays === 1) return 'Vence amanhã';
    if (diffDays === -1) return 'Venceu ontem';
    if (diffDays < -1 && diffDays >= -30) return `Venceu há ${Math.abs(diffDays)} dias`;
    if (diffDays > 1 && diffDays <= 14) return `Vence em ${diffDays} dias`;
    return `Vence em ${formatDate(datePart)}`;
  }

  const label = context === 'received' ? 'Recebido' : 'Pago';
  if (diffDays === 0) return `${label} hoje`;
  if (diffDays === -1) return `${label} ontem`;
  if (diffDays < -1 && diffDays >= -7) return `${label} há ${Math.abs(diffDays)} dias`;
  return `${label} em ${formatDate(datePart)}`;
}

export const PAYMENT_METHODS = [
  { value: 'pix', label: 'Pix' },
  { value: 'credit_card', label: 'Cartão de Crédito' },
  { value: 'bank_transfer', label: 'Transf. bancária' },
  { value: 'debit', label: 'Débito' },
  { value: 'cash', label: 'Dinheiro' },
  { value: 'boleto', label: 'Boleto' },
];

export const PAYMENT_METHOD_LABELS = Object.fromEntries(
  PAYMENT_METHODS.map((m) => [m.value, m.label])
);

export const TRANSACTION_CONDITIONS = [
  { value: 'spot', label: 'À vista' },
  { value: 'installment', label: 'Parcelado' },
  { value: 'recurring', label: 'Recorrente' },
];

export const CONDITION_LABELS = Object.fromEntries(
  TRANSACTION_CONDITIONS.map((c) => [c.value, c.label])
);

export const RECURRENCE_FREQUENCIES = [
  { value: 'monthly', label: 'Mensal' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'daily', label: 'Diária' },
  { value: 'custom_days', label: 'Dias da semana' },
];

export const WEEKDAY_OPTIONS = [
  { value: 0, short: 'Dom', label: 'Domingo' },
  { value: 1, short: 'Seg', label: 'Segunda' },
  { value: 2, short: 'Ter', label: 'Terça' },
  { value: 3, short: 'Qua', label: 'Quarta' },
  { value: 4, short: 'Qui', label: 'Quinta' },
  { value: 5, short: 'Sex', label: 'Sexta' },
  { value: 6, short: 'Sáb', label: 'Sábado' },
];

export function formatDateGroupHeader(isoDate) {
  if (!isoDate) return '';
  const datePart = String(isoDate).slice(0, 10);
  const parts = datePart.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate);
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
    .format(dt)
    .replace('.', '')
    .toUpperCase();
  const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(dt)
    .replace('.', '')
    .toUpperCase();
  return `${weekday}, ${String(d).padStart(2, '0')} ${monthShort} ${y}`;
}

export function getInitials(text) {
  const clean = String(text || '')
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '??';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${Math.round(num)} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(num / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}
