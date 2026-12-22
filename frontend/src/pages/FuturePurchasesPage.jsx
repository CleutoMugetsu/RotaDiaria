import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  ShoppingBag,
  ExternalLink,
  CheckCircle2,
  Check,
  Undo2,
  ArrowRightLeft,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  Clock,
  Tag,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from '../components/CurrencyCalculatorInput';
import {
  PAYMENT_METHODS,
  formatCurrency,
  formatDate,
  getLocalDateString,
} from '../lib/constants';

const PRIORITY_META = {
  high: {
    label: 'Alta',
    className: 'bg-red-500/15 text-red-700 dark:text-red-300',
  },
  medium: {
    label: 'Média',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  low: {
    label: 'Baixa',
    className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
};

function PurchaseCardImage({ url, title }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [url]);

  if (!url || broken) {
    return (
      <div className="flex h-48 w-full flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400 dark:bg-slate-950/80 dark:text-slate-600">
        <ImageIcon className="h-8 w-8 stroke-[1.5]" />
        <span className="text-[11px] font-medium uppercase tracking-wide">
          Sem imagem
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-48 w-full items-center justify-center overflow-hidden bg-white p-3">
      <img
        src={url}
        alt={title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-full w-full object-contain object-center transition-transform duration-300 group-hover:scale-105"
      />
    </div>
  );
}

export default function FuturePurchasesPage({
  categories,
  accounts,
  creditCards,
  refreshKey,
  onChanged,
}) {
  const { maskCurrency } = usePrivacy();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({
    total_planned_count: 0,
    total_planned_amount: 0,
    total_purchased_count: 0,
    total_purchased_amount: 0,
  });
  const [totalsByCategory, setTotalsByCategory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters (default mirrors ContaSilva: price_desc, planned vs purchased toggle)
  const [search, setSearch] = useState('');
  const [verFinalizadas, setVerFinalizadas] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | 'none' | '<id>'
  const [sort, setSort] = useState('price_desc'); // 'price_desc' | 'price_asc' | 'recent' | 'oldest' | 'priority'

  // Modals
  const [editModal, setEditModal] = useState({ open: false, item: null });
  const [convertItem, setConvertItem] = useState(null);

  const statusFilter = verFinalizadas ? 'purchased' : 'planned';

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getFuturePurchases({
        status: statusFilter,
        sort,
        q: search.trim() || undefined,
      });
      setItems(res?.items || []);
      if (res?.summary) setSummary(res.summary);
      setTotalsByCategory(Array.isArray(res?.totals_by_category) ? res.totals_by_category : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar compras futuras.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sort, search]);

  useEffect(() => {
    const t = setTimeout(load, 120);
    return () => clearTimeout(t);
  }, [load, refreshKey]);

  const effectiveCategoriesBreakdown = useMemo(() => {
    if (totalsByCategory.length > 0 && !search.trim()) {
      return totalsByCategory;
    }
    const map = new Map();
    for (const item of items) {
      const key = item.category_id ? String(item.category_id) : 'none';
      const prev = map.get(key) || {
        category_id: item.category_id ?? null,
        category_name: item.category_name || 'Sem categoria',
        category_color: item.category_color || '#64748b',
        total: 0,
        count: 0,
      };
      prev.total += Number(item.estimated_price) || 0;
      prev.count += 1;
      map.set(key, prev);
    }
    const arr = Array.from(map.values()).sort((a, b) => b.total - a.total);
    const totalAll = arr.reduce((s, r) => s + r.total, 0);
    return arr.map((r) => ({
      ...r,
      total: Math.round(r.total * 100) / 100,
      percentage: totalAll > 0 ? Math.round((r.total / totalAll) * 100) : 0,
    }));
  }, [totalsByCategory, items, search]);

  const totalGeralView = verFinalizadas
    ? Number(summary.total_purchased_amount) || 0
    : Number(summary.total_planned_amount) || 0;
  const totalCountView = verFinalizadas
    ? Number(summary.total_purchased_count) || 0
    : Number(summary.total_planned_count) || 0;

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'all') return items;
    if (categoryFilter === 'none') return items.filter((i) => !i.category_id);
    return items.filter((i) => String(i.category_id) === String(categoryFilter));
  }, [items, categoryFilter]);

  async function handleToggleStatus(item) {
    try {
      const nextStatus = item.status === 'purchased' ? 'planned' : 'purchased';
      await api.updateFuturePurchase(item.id, { status: nextStatus });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar status.');
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Excluir "${item.title}" das compras futuras?`)) return;
    try {
      await api.deleteFuturePurchase(item.id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao excluir item.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header (faithful ContaSilva wishlist-page.tsx) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Compras Futuras</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Wishlist e planejamento: organize itens desejados, fotos, links e acompanhe o total estimado.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEditModal({ open: true, item: null })}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500 sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Adicionar Item
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Summary Panel: Total Geral + Breakdown por Categoria (faithful wishlist-summary.tsx) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-white to-white p-5 shadow-sm dark:via-slate-900 dark:to-slate-900 md:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {verFinalizadas ? 'Total em Compras Finalizadas' : 'Valor Total Estimado'}
            </span>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <ShoppingBag className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-4">
            <p className="text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100 lg:text-3xl">
              {maskCurrency(totalGeralView)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {totalCountView}{' '}
              {totalCountView === 1 ? 'item cadastrado' : 'itens cadastrados'} na lista
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-indigo-500" />
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Total por Categoria
              </span>
            </div>

            {categoryFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Mostrar todas
              </button>
            )}
          </div>

          {effectiveCategoriesBreakdown.length === 0 ? (
            <p className="py-3 text-xs text-slate-500 dark:text-slate-400">
              Nenhuma categoria cadastrada ainda nesta visão.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {effectiveCategoriesBreakdown.map((cat) => {
                const key = cat.category_id ? String(cat.category_id) : 'none';
                const isSelected = categoryFilter === key;
                const barColor = cat.category_color || '#6366f1';

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategoryFilter(isSelected ? 'all' : key)}
                    className={`rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10 shadow-sm'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span className="truncate text-slate-900 dark:text-slate-100">
                        {cat.category_name}
                      </span>
                      <span className="shrink-0 font-normal text-slate-500 dark:text-slate-400">
                        {cat.percentage}%
                      </span>
                    </div>

                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {maskCurrency(cat.total)}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {cat.count} {cat.count === 1 ? 'item' : 'itens'}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(cat.percentage, 4)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Controls Bar (faithful wishlist-page.tsx) */}
      <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou categoria..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle button positioned immediately to the left of category filter */}
          <button
            type="button"
            onClick={() => {
              setVerFinalizadas((prev) => !prev);
              setCategoryFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              verFinalizadas
                ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-500'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {verFinalizadas ? (
              <>
                <Clock className="h-3.5 w-3.5" />
                <span>Ver pendentes</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Já finalizadas</span>
              </>
            )}
          </button>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrar por categoria"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">Todas as Categorias</option>
            <option value="none">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Ordenar itens"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="price_desc">Preço: Maior para Menor</option>
            <option value="price_asc">Preço: Menor para Maior</option>
            <option value="recent">Mais Recentes</option>
            <option value="oldest">Mais Antigos</option>
            <option value="priority">Prioridade</option>
          </select>
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Carregando compras futuras...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900/50">
          {verFinalizadas ? (
            <CheckCircle2 className="mx-auto h-9 w-9 text-slate-400" />
          ) : (
            <ShoppingBag className="mx-auto h-9 w-9 text-slate-400" />
          )}
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
            {verFinalizadas
              ? 'Nenhuma compra finalizada encontrada.'
              : categoryFilter !== 'all' || search.trim()
              ? 'Nenhum item encontrado para os filtros selecionados.'
              : 'Nenhum item na sua lista de Compras Futuras.'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            {verFinalizadas
              ? 'Ao marcar um item como "Comprada", ele sairá da vitrine principal e aparecerá nesta lista.'
              : 'Cadastre itens que você deseja adquirir e acompanhe o total estimado por categoria.'}
          </p>
          {categoryFilter !== 'all' || search.trim() ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Limpar Filtros
            </button>
          ) : verFinalizadas ? (
            <button
              type="button"
              onClick={() => setVerFinalizadas(false)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Clock className="h-3.5 w-3.5" />
              Ver Itens Pendentes
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditModal({ open: true, item: null })}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              Adicionar Primeiro Item
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredItems.map((item) => {
            const prio = PRIORITY_META[item.priority] || PRIORITY_META.medium;
            const isPurchased = item.status === 'purchased';

            return (
              <article
                key={item.id}
                className={`group flex h-full flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-200 hover:shadow-md dark:bg-slate-900 ${
                  isPurchased
                    ? 'border-emerald-400/50 dark:border-emerald-900/70'
                    : 'border-slate-200 hover:border-indigo-400 dark:border-slate-800 dark:hover:border-indigo-500/70'
                }`}
              >
                {/* Photo / Fallback with floating badges */}
                <div className="relative border-b border-slate-200 dark:border-slate-800">
                  <PurchaseCardImage url={item.image_url} title={item.title} />

                  {/* Top-left floating badges: Category + Priority + Status */}
                  <div className="absolute left-2.5 top-2.5 flex max-w-[75%] flex-wrap items-center gap-1.5">
                    {item.category_name && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md"
                      >
                        <Tag
                          className="h-2.5 w-2.5"
                          style={{ color: item.category_color || '#818cf8' }}
                        />
                        <span className="max-w-[110px] truncate">{item.category_name}</span>
                      </span>
                    )}
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold backdrop-blur-md ${prio.className}`}>
                      {prio.label}
                    </span>
                    {isPurchased && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-bold text-white">
                        <Check className="h-2.5 w-2.5" />
                        Finalizada
                      </span>
                    )}
                  </div>

                  {/* Top-right Edit / Delete quick buttons */}
                  <div className="absolute right-2 top-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditModal({ open: true, item })}
                      className="rounded-full bg-slate-900/75 p-1.5 text-white backdrop-blur-md transition hover:bg-indigo-600"
                      title="Editar item"
                      aria-label={`Editar ${item.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="rounded-full bg-slate-900/75 p-1.5 text-white backdrop-blur-md transition hover:bg-red-600"
                      title="Excluir item"
                      aria-label={`Excluir ${item.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Content */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div className="space-y-1.5">
                    <p
                      className={`text-xl font-bold tabular-nums tracking-tight ${
                        isPurchased
                          ? 'text-slate-400 line-through decoration-slate-400/60 dark:text-slate-500'
                          : 'text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      {maskCurrency(item.estimated_price)}
                    </p>

                    <h3
                      className={`line-clamp-2 text-sm font-medium leading-snug ${
                        isPurchased
                          ? 'text-slate-400 line-through decoration-slate-400/50 dark:text-slate-500'
                          : 'text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400'
                      }`}
                      title={item.title}
                    >
                      {item.title}
                    </h3>

                    {item.description && (
                      <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {item.description}
                      </p>
                    )}

                    {isPurchased && item.purchased_at && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Finalizado em {formatDate(item.purchased_at)}
                        {item.transaction_id ? ` • Lançamento #${item.transaction_id}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Footer Actions (faithful wishlist-card.tsx + conversion) */}
                  <div className="flex flex-col gap-2 pt-4">
                    {!isPurchased ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(item)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Marcar como Comprada
                        </button>
                        <button
                          type="button"
                          onClick={() => setConvertItem(item)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:text-indigo-300"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          Converter em Lançamento
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(item)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        Voltar para pendentes
                      </button>
                    )}

                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                        title="Abrir página do produto"
                      >
                        <span>Ver produto</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="inline-flex w-full cursor-default items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-400 opacity-60 dark:border-slate-800 dark:text-slate-500"
                      >
                        Sem link externo
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editModal.open && (
        <FuturePurchaseModal
          item={editModal.item}
          categories={categories}
          onClose={() => setEditModal({ open: false, item: null })}
          onSaved={async () => {
            setEditModal({ open: false, item: null });
            await load();
            onChanged?.();
          }}
        />
      )}

      {convertItem && (
        <ConvertPurchaseModal
          item={convertItem}
          categories={categories}
          accounts={accounts}
          creditCards={creditCards}
          onClose={() => setConvertItem(null)}
          onConverted={async () => {
            setConvertItem(null);
            await load();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

function FuturePurchaseModal({ item, categories, onClose, onSaved }) {
  const isEdit = Boolean(item?.id);
  const [form, setForm] = useState({
    title: item?.title || '',
    description: item?.description || '',
    estimated_price: item?.estimated_price !== undefined ? String(item.estimated_price) : '',
    url: item?.url || '',
    image_url: item?.image_url || '',
    category_id: item?.category_id ? String(item.category_id) : '',
    priority: item?.priority || 'medium',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const price = parseCurrencyInput(form.estimated_price || '0');
    if (!form.title.trim()) {
      setError('Informe o nome/título do item.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setError('Informe um preço estimado válido.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        estimated_price: price,
        url: form.url.trim() || null,
        image_url: form.image_url.trim() || null,
        category_id: form.category_id ? Number(form.category_id) : null,
        priority: form.priority,
      };
      if (isEdit) await api.updateFuturePurchase(item.id, payload);
      else await api.createFuturePurchase(payload);
      onSaved();
    } catch (err) {
      setError(err.message || 'Erro ao salvar item.');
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
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold">
            {isEdit ? 'Editar Compra Futura' : 'Nova Compra Futura'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="fp-title" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Item / Produto *
              </label>
              <input
                id="fp-title"
                type="text"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Ex.: Monitor Ultrawide, Cadeira ergonômica..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fp-price" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Preço Estimado (R$)
                </label>
                <CurrencyCalculatorInput
                  id="fp-price"
                  name="estimated_price"
                  value={form.estimated_price}
                  onChange={(val) => setForm((p) => ({ ...p, estimated_price: val }))}
                  placeholder="0,00 ou 1200 + 80"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label htmlFor="fp-priority" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Prioridade
                </label>
                <select
                  id="fp-priority"
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="high">Alta</option>
                  <option value="medium">Média</option>
                  <option value="low">Baixa</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="fp-cat" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Categoria
              </label>
              <select
                id="fp-cat"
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
              <label htmlFor="fp-url" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Link do Produto (opcional)
              </label>
              <input
                id="fp-url"
                type="url"
                value={form.url}
                onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="fp-img" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                URL da Imagem (opcional — suporta .webp, .jpg, .png e data:image/)
              </label>
              <input
                id="fp-img"
                type="text"
                value={form.image_url}
                onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
                placeholder="https://.../foto.webp"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="fp-desc" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Observações (opcional)
              </label>
              <textarea
                id="fp-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Especificações, loja preferida, cupom..."
                className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ConvertPurchaseModal({
  item,
  categories,
  accounts,
  creditCards,
  onClose,
  onConverted,
}) {
  const [form, setForm] = useState({
    amount: String(item.estimated_price ?? 0),
    date: getLocalDateString(),
    source: accounts[0]
      ? `acc:${accounts[0].id}`
      : creditCards[0]
      ? `card:${creditCards[0].id}`
      : '',
    category_id: item.category_id ? String(item.category_id) : '',
    payment_method: accounts[0] ? 'pix' : 'credit_card',
    condition: 'spot',
    installment_total: '2',
    amount_mode: 'total',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const numAmount = parseCurrencyInput(form.amount);
    if (!Number.isFinite(numAmount) || numAmount < 0) {
      setError('Informe um valor válido.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        amount: numAmount,
        date: form.date,
        category_id: form.category_id ? Number(form.category_id) : null,
        account_id: form.source.startsWith('acc:') ? Number(form.source.slice(4)) : null,
        credit_card_id: form.source.startsWith('card:') ? Number(form.source.slice(5)) : null,
        payment_method: form.payment_method || null,
        condition: form.condition,
      };
      if (form.condition === 'installment') {
        payload.installment_total = Number(form.installment_total);
        payload.amount_mode = form.amount_mode;
      }
      await api.convertFuturePurchase(item.id, payload);
      onConverted();
    } catch (err) {
      setError(err.message || 'Erro ao converter em lançamento.');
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
            <h3 className="text-base font-semibold">Converter em Lançamento</h3>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {item.title} • Estimado: {formatCurrency(item.estimated_price)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="conv-amount" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Valor Real (R$)
              </label>
              <CurrencyCalculatorInput
                id="conv-amount"
                name="amount"
                value={form.amount}
                onChange={(val) => setForm((p) => ({ ...p, amount: val }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="conv-date" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Data
              </label>
              <input
                id="conv-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label htmlFor="conv-source" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Conta ou Cartão
            </label>
            <select
              id="conv-source"
              value={form.source}
              onChange={(e) => {
                const val = e.target.value;
                setForm((p) => ({
                  ...p,
                  source: val,
                  payment_method: val.startsWith('card:') ? 'credit_card' : p.payment_method,
                }));
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Sem vínculo</option>
              {accounts.map((a) => (
                <option key={`acc-${a.id}`} value={`acc:${a.id}`}>
                  Conta: {a.name}
                </option>
              ))}
              {creditCards.map((c) => (
                <option key={`card-${c.id}`} value={`card:${c.id}`}>
                  Cartão: {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="conv-cat" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Categoria
              </label>
              <select
                id="conv-cat"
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
              <label htmlFor="conv-pm" className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Pagamento
              </label>
              <select
                id="conv-pm"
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
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, condition: 'spot' }))}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  form.condition === 'spot'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                À vista
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, condition: 'installment' }))}
                className={`rounded-lg py-1.5 text-xs font-semibold ${
                  form.condition === 'installment'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Parcelado
              </button>
            </div>

            {form.condition === 'installment' && (
              <div className="grid grid-cols-2 gap-2 pt-2">
                <input
                  type="number"
                  min="2"
                  max="120"
                  value={form.installment_total}
                  onChange={(e) => setForm((p) => ({ ...p, installment_total: e.target.value }))}
                  placeholder="Parcelas"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <select
                  value={form.amount_mode}
                  onChange={(e) => setForm((p) => ({ ...p, amount_mode: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="total">Valor é total</option>
                  <option value="installment">Valor é da parcela</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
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
              className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {saving ? 'Convertendo...' : 'Confirmar Compra'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
