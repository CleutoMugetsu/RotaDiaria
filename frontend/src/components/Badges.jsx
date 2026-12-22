import { PRIORITIES, STATUSES, getCategoryIcon, getCategoryMeta } from '../lib/constants';

export function PriorityBadge({ priority, compact = false }) {
  const meta = PRIORITIES[priority] || PRIORITIES[3];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${meta.badge}`}
      title={`Prioridade ${meta.value}: ${meta.label}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      <span>{compact ? meta.short : meta.label}</span>
    </span>
  );
}

export function StatusBadge({ status }) {
  const meta = STATUSES[status] || STATUSES.open;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${meta.badge}`}
    >
      {meta.label}
    </span>
  );
}

export function CategoryBadge({ categories, categoryName, size = 'sm' }) {
  const meta = getCategoryMeta(categories, categoryName);
  const Icon = getCategoryIcon(meta.icon);
  const paddingClass = size === 'xs' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${paddingClass}`}
      style={{
        backgroundColor: `${meta.color}18`,
        borderColor: `${meta.color}45`,
        color: meta.color,
      }}
    >
      <Icon className={size === 'xs' ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
      <span>{meta.name}</span>
    </span>
  );
}
