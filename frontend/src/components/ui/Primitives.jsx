import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import { formatMonthLabel, getCurrentMonthString, shiftMonth } from '../../lib/constants';

function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function Card({ className = '', ...props }) {
  return (
    <div
      className={cx(
        'flex flex-col rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className = '', ...props }) {
  return <div className={cx('flex flex-col gap-1.5 px-6 pt-6', className)} {...props} />;
}

export function CardTitle({ className = '', ...props }) {
  return <h3 className={cx('text-base font-semibold leading-none tracking-tight', className)} {...props} />;
}

export function CardDescription({ className = '', ...props }) {
  return <p className={cx('text-sm text-slate-500 dark:text-slate-400', className)} {...props} />;
}

export function CardContent({ className = '', ...props }) {
  return <div className={cx('px-6 py-4', className)} {...props} />;
}

export function CardFooter({ className = '', ...props }) {
  return <div className={cx('flex items-center px-6 pb-6', className)} {...props} />;
}

const BADGE_VARIANTS = {
  default: 'bg-indigo-600 text-white border-transparent',
  secondary: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  success: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
  info: 'bg-sky-500/15 text-sky-700 border-sky-500/25 dark:text-sky-300',
  warning: 'bg-amber-500/15 text-amber-700 border-amber-500/25 dark:text-amber-300',
  destructive: 'bg-red-500/15 text-red-700 border-red-500/25 dark:text-red-300',
  outline: 'bg-transparent text-slate-700 border-slate-300 dark:text-slate-300 dark:border-slate-700',
};

export function Badge({ variant = 'default', className = '', ...props }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors',
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.default,
        className
      )}
      {...props}
    />
  );
}

const BUTTON_VARIANTS = {
  default:
    'bg-indigo-600 text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-500 border border-transparent',
  outline:
    'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
  ghost:
    'border border-transparent bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
  destructive:
    'bg-red-600 text-white shadow-sm hover:bg-red-500 border border-transparent',
};

const BUTTON_SIZES = {
  default: 'h-9 px-4 py-2 text-sm',
  sm: 'h-8 px-3 py-1.5 text-xs',
  icon: 'h-9 w-9 p-0',
};

export function Button({
  type = 'button',
  variant = 'default',
  size = 'default',
  className = '',
  disabled = false,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:pointer-events-none disabled:opacity-50',
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.default,
        BUTTON_SIZES[size] || BUTTON_SIZES.default,
        className
      )}
      {...props}
    />
  );
}

export function Input({ className = '', ...props }) {
  return (
    <input
      className={cx(
        'flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
      {...props}
    />
  );
}

export function Label({ className = '', ...props }) {
  return (
    <label
      className={cx(
        'text-sm font-medium leading-none text-slate-700 peer-disabled:cursor-not-allowed peer-disabled:opacity-70 dark:text-slate-200',
        className
      )}
      {...props}
    />
  );
}

export function Textarea({ className = '', ...props }) {
  return (
    <textarea
      className={cx(
        'flex min-h-[76px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500',
        className
      )}
      {...props}
    />
  );
}

export function Select({ className = '', ...props }) {
  return (
    <select
      className={cx(
        'flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
        className
      )}
      {...props}
    />
  );
}

export function Separator({ className = '', orientation = 'horizontal', ...props }) {
  return (
    <div
      role="separator"
      className={cx(
        orientation === 'vertical'
          ? 'h-full w-px bg-slate-200 dark:bg-slate-800'
          : 'h-px w-full bg-slate-200 dark:bg-slate-800',
        className
      )}
      {...props}
    />
  );
}

export function Progress({
  value = 0,
  className = '',
  indicatorClassName = '',
  indicatorStyle,
  'aria-label': ariaLabel,
}) {
  const clamped = Math.min(Math.max(Number(value) || 0, 0), 100);
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
      className={cx(
        'relative h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800',
        className
      )}
    >
      <div
        className={cx('h-full rounded-full bg-indigo-500 transition-all duration-300', indicatorClassName)}
        style={{ width: `${clamped}%`, ...indicatorStyle }}
      />
    </div>
  );
}

export function TabsList({ className = '', ...props }) {
  return (
    <div
      role="tablist"
      className={cx(
        'inline-flex h-9 items-center justify-center rounded-lg bg-slate-200/70 p-1 text-slate-600 dark:bg-slate-800/80 dark:text-slate-400',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ active = false, className = '', ...props }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cx(
        'inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-all',
        active
          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
        className
      )}
      {...props}
    />
  );
}

export function DialogShell({
  open,
  onClose,
  title,
  description,
  maxWidthClass = 'sm:max-w-lg',
  children,
}) {
  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100',
          maxWidthClass
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold leading-none tracking-tight">{title}</h3>
            {description && (
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel = 'Remover',
  pendingLabel = 'Removendo...',
  confirmVariant = 'destructive',
  busy = false,
  onConfirm,
}) {
  if (!open) return null;

  return (
    <DialogShell open={open} onClose={busy ? undefined : onClose} title={title} maxWidthClass="sm:max-w-md">
      <div className="space-y-5">
        <div className="text-sm text-slate-600 dark:text-slate-300">{description}</div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} disabled={busy}>
            {busy ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </DialogShell>
  );
}

export function DropdownMenu({ trigger, items, align = 'right', className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function onEsc(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div className={cx('relative inline-flex', className)} ref={ref}>
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open && (
        <div
          role="menu"
          className={cx(
            'absolute top-full z-40 mt-1.5 min-w-[168px] overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {items.map((item, idx) => {
            if (item.separator) {
              return <div key={`sep-${idx}`} className="my-1 h-px bg-slate-200 dark:bg-slate-800" />;
            }
            const Icon = item.icon;
            return (
              <button
                key={item.key || item.label || idx}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
                className={cx(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition',
                  item.destructive
                    ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
                    : item.active
                    ? 'bg-indigo-500/10 font-semibold text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ media, title, description, className = '', children }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      {media && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
          {media}
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>
      )}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

/* ---------- 1:1 port of month-navigation.tsx ---------- */
export function MonthNavigationCard({ month, onChange }) {
  const currentMonth = getCurrentMonthString();
  const isDifferentFromCurrent = month !== currentMonth;

  return (
    <Card className="sticky top-[4.5rem] z-20 flex w-full flex-row items-center justify-between gap-2 bg-white/85 px-3 py-2.5 backdrop-blur-md dark:bg-slate-900/80 sm:px-4">
      <div className="flex min-w-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => onChange(shiftMonth(month, -1))}
          aria-label="Mês anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <div className="flex min-w-[146px] items-center justify-center gap-1.5 px-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Calendar className="h-4 w-4 shrink-0 text-indigo-500" />
          <span className="truncate capitalize">{formatMonthLabel(month)}</span>
        </div>

        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => onChange(shiftMonth(month, 1))}
          aria-label="Próximo mês"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {isDifferentFromCurrent && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange(currentMonth)}
          className="h-8 gap-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Mês atual</span>
        </Button>
      )}
    </Card>
  );
}

/* ---------- 1:1 port of widget-card.tsx ---------- */
export function WidgetCard({
  title,
  subtitle,
  icon,
  action,
  className = '',
  contentClassName = '',
  children,
}) {
  return (
    <Card className={cx('relative flex h-full flex-col gap-2 overflow-hidden', className)}>
      <CardHeader className="gap-2 pb-2">
        <div className="flex w-full items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {icon && <span className="shrink-0 text-indigo-500">{icon}</span>}
              <span className="truncate">{title}</span>
            </CardTitle>
            {subtitle && (
              <CardDescription className="mt-1 text-xs tracking-tight">
                {subtitle}
              </CardDescription>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
        <Separator className="mt-1" />
      </CardHeader>

      <CardContent className={cx('flex flex-1 flex-col pt-1', contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}
