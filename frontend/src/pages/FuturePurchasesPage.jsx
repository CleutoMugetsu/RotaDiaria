import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Image as ImageIcon,
  Loader2,
  MoreVertical,
  Pencil,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  Undo2,
  ArrowRightLeft,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from '../components/CurrencyCalculatorInput';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  DialogShell,
  DropdownMenu,
  EmptyState,
  Input,
  Label,
  Select,
} from '../components/ui/Primitives';
import {
  PAYMENT_METHODS,
  formatCurrency,
  getLocalDateString,
} from '../lib/constants';

const CATEGORY_SUGGESTIONS = [
  'Cozinha',
  'Eletrodomésticos',
  'Sala',
  'Quarto',
  'Banheiro',
  'Lavanderia',
  'Decoração',
  'Tecnologia',
];

const SORT_LABELS = {
  price_desc: { label: 'Preço: Maior para Menor', icon: ArrowDown },
  price_asc: { label: 'Preço: Menor para Maior', icon: ArrowUp },
  recent: { label: 'Mais Recentes', icon: ArrowDownWideNarrow },
  oldest: { label: 'Mais Antigos', icon: ArrowUpNarrowWide },
};

/* ---------- 1:1 port of wishlist-summary.tsx ---------- */
function WishlistSummary({
  items,
  selectedCategory = 'all',
  onSelectCategory,
  title = 'Valor Total Estimado',
}) {
  const { maskCurrency } = usePrivacy();

  const totalGeral = items.reduce(
    (acc, item) => acc + (Number(item.estimated_price) || 0),
    0
  );

  const categoryStats = items.reduce((acc, item) => {
    const cat = (item.category_label || item.category_name || '').trim() || 'Sem categoria';
    const price = Number(item.estimated_price) || 0;
    if (!acc[cat]) {
      acc[cat] = { total: 0, count: 0 };
    }
    acc[cat].total += price;
    acc[cat].count += 1;
    return acc;
  }, {});

  const categoriesList = Object.entries(categoryStats).sort(
    (a, b) => b[1].total - a[1].total
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-white to-white dark:via-slate-900 dark:to-slate-900 md:col-span-1">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                {title}
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <ShoppingBag className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 lg:text-3xl">
                {maskCurrency(totalGeral)}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {items.length}{' '}
                {items.length === 1 ? 'item cadastrado' : 'itens cadastrados'} na lista
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  Total por Categoria
                </span>
              </div>
              {selectedCategory !== 'all' && onSelectCategory && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('all')}
                  className="cursor-pointer text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Mostrar todas
                </button>
              )}
            </div>

            {categoriesList.length === 0 ? (
              <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                Nenhuma categoria cadastrada ainda.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {categoriesList.map(([cat, data]) => {
                  const percentage =
                    totalGeral > 0
                      ? Math.round((data.total / totalGeral) * 100)
                      : 0;
                  const isSelected = selectedCategory === cat;

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onSelectCategory?.(isSelected ? 'all' : cat)}
                      className={`cursor-pointer rounded-lg border p-2.5 text-left transition-all ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-500/10 shadow-sm'
                          : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="max-w-[120px] truncate text-slate-900 dark:text-slate-100">
                          {cat}
                        </span>
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {percentage}%
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {maskCurrency(data.total)}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {data.count} {data.count === 1 ? 'item' : 'itens'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                          style={{ width: `${Math.max(percentage, 4)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ---------- 1:1 port of wishlist-card.tsx ---------- */
function WishlistCard({ item, onEdit, onConvert, onDelete, onStatusChange }) {
  const { maskCurrency } = usePrivacy();
  const [imageError, setImageError] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [item.image_url]);

  const isFinalizada = item.status === 'purchased';
  const hasValidPhoto = Boolean(item.image_url && !imageError);
  const priceNumber = Number(item.estimated_price) || 0;
  const categoryText = (item.category_label || item.category_name || '').trim() || 'Sem categoria';

  async function handleDelete() {
    try {
      setIsDeleting(true);
      await onDelete(item);
      setDeleteDialogOpen(false);
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleToggleStatus() {
    try {
      setIsUpdatingStatus(true);
      await onStatusChange(item, isFinalizada ? 'planned' : 'purchased');
    } finally {
      setIsUpdatingStatus(false);
    }
  }

  return (
    <>
      <Card className="group flex h-full flex-col gap-0 overflow-hidden py-0 transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700">
        {/* Foto / Imagem do Produto com Fallback */}
        <div className="relative flex h-48 w-full shrink-0 items-center justify-center overflow-hidden border-b border-slate-200 bg-white p-3 dark:border-slate-800">
          {hasValidPhoto ? (
            <img
              src={item.image_url}
              alt={item.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="h-48 w-full object-contain object-center transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-48 w-full flex-col items-center justify-center gap-1.5 bg-slate-100/80 p-4 text-slate-400">
              <ImageIcon className="h-8 w-8 stroke-1" />
              <span className="text-[11px] font-medium uppercase tracking-wide">
                Sem imagem
              </span>
            </div>
          )}

          {/* Badges Flutuantes (Categoria e Status) */}
          <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
            <Badge
              variant="secondary"
              className="border-slate-200/80 bg-white/90 text-[11px] font-medium text-slate-900 shadow-sm backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/85 dark:text-slate-100"
            >
              <Tag className="h-3 w-3 text-indigo-500" />
              <span className="max-w-[120px] truncate">{categoryText}</span>
            </Badge>

            {isFinalizada && (
              <Badge className="border-transparent bg-emerald-600/95 text-[11px] font-medium text-white shadow-sm">
                <Check className="h-3 w-3" />
                <span>Finalizada</span>
              </Badge>
            )}
          </div>

          {/* Menu de Ações (Editar / Excluir) */}
          <div className="absolute right-2 top-2">
            <DropdownMenu
              align="right"
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full bg-white/85 text-slate-900 shadow-sm backdrop-blur-md hover:bg-white dark:bg-slate-900/85 dark:text-slate-100 dark:hover:bg-slate-900"
                  title="Opções do item"
                >
                  <MoreVertical className="h-4 w-4" />
                  <span className="sr-only">Opções</span>
                </Button>
              }
              items={[
                { key: 'edit', label: 'Editar', icon: Pencil, onClick: () => onEdit(item) },
                { separator: true },
                {
                  key: 'delete',
                  label: 'Excluir',
                  icon: Trash2,
                  destructive: true,
                  onClick: () => setDeleteDialogOpen(true),
                },
              ]}
            />
          </div>
        </div>

        {/* Conteúdo e Ações */}
        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="flex flex-col gap-2">
            <div
              className={`text-xl font-bold tracking-tight ${
                isFinalizada
                  ? 'text-slate-400 line-through decoration-slate-400/60 dark:text-slate-500'
                  : 'text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {maskCurrency(priceNumber)}
            </div>

            <h3
              className={`line-clamp-2 text-sm font-medium leading-snug transition-colors ${
                isFinalizada
                  ? 'text-slate-400 line-through decoration-slate-400/40 dark:text-slate-500'
                  : 'text-slate-900 group-hover:text-indigo-600 dark:text-slate-100 dark:group-hover:text-indigo-400'
              }`}
              title={item.title}
            >
              {item.title}
            </h3>
          </div>

          <div className="flex flex-col gap-2 pt-4">
            {!isFinalizada ? (
              <>
                <Button
                  size="sm"
                  onClick={handleToggleStatus}
                  disabled={isUpdatingStatus}
                  className="w-full bg-emerald-600 text-xs font-medium text-white shadow-sm hover:bg-emerald-700"
                >
                  {isUpdatingStatus ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>Marcar como Comprada</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onConvert(item)}
                  className="w-full border-indigo-500/40 bg-indigo-500/10 text-xs font-medium text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Converter em Lançamento</span>
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={handleToggleStatus}
                disabled={isUpdatingStatus}
                className="w-full text-xs font-medium"
              >
                {isUpdatingStatus ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                <span>Voltar para pendentes</span>
              </Button>
            )}

            {item.url ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir página do produto"
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-indigo-400/50 hover:bg-indigo-500/5 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-indigo-300"
              >
                <span>Ver produto</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full cursor-default text-xs text-slate-400 opacity-50"
                disabled
              >
                Sem link externo
              </Button>
            )}
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Excluir item da lista?"
        description={
          <>
            Tem certeza de que deseja remover <strong>&quot;{item.title}&quot;</strong>? Esta ação
            não poderá ser desfeita.
          </>
        }
        confirmLabel="Excluir Item"
        pendingLabel="Excluindo..."
        busy={isDeleting}
        onConfirm={handleDelete}
      />
    </>
  );
}

/* ---------- 1:1 port of wishlist-dialog.tsx ---------- */
function WishlistDialog({ open, onClose, item, onSaved }) {
  const isEditing = Boolean(item);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState('');

  const [descricao, setDescricao] = useState('');
  const [preco, setPreco] = useState('');
  const [categoria, setCategoria] = useState('Cozinha');
  const [linkProduto, setLinkProduto] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (item) {
      setDescricao(item.title ?? '');
      setPreco(item.estimated_price ? String(item.estimated_price) : '');
      setCategoria(item.category_label || item.category_name || '');
      setLinkProduto(item.url ?? '');
      setFotoUrl(item.image_url ?? '');
      setImageError(false);
    } else {
      setDescricao('');
      setPreco('');
      setCategoria('Cozinha');
      setLinkProduto('');
      setFotoUrl('');
      setImageError(false);
    }
  }, [item, open]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!descricao.trim()) {
      setError('Informe a descrição do produto.');
      return;
    }

    const parsedPrice = parseCurrencyInput(preco);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError('Informe um preço válido maior que zero.');
      return;
    }

    if (!categoria.trim()) {
      setError('Informe uma categoria.');
      return;
    }

    try {
      setIsPending(true);
      const payload = {
        title: descricao.trim(),
        estimated_price: parsedPrice,
        category_label: categoria.trim(),
        url: linkProduto.trim() || null,
        image_url: fotoUrl.trim() || null,
      };
      if (isEditing && item) {
        await api.updateFuturePurchase(item.id, payload);
      } else {
        await api.createFuturePurchase(payload);
      }
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Ocorreu um erro ao salvar o item.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <DialogShell
      open={open}
      onClose={isPending ? undefined : onClose}
      title={isEditing ? 'Editar Item Desejado' : 'Adicionar Item Desejado'}
      description="Cadastre os detalhes do item para a sua lista de compras futuras e enxoval."
      maxWidthClass="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 py-1">
        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}

        {/* Descrição */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="descricao">
            Descrição do Produto <span className="text-red-500">*</span>
          </Label>
          <Input
            id="descricao"
            placeholder="Ex: Geladeira Frost Free Inverse 443L"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            required
            autoFocus
          />
        </div>

        {/* Preço e Categoria */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preco">
              Preço Estimado <span className="text-red-500">*</span>
            </Label>
            <CurrencyCalculatorInput
              id="preco"
              name="preco"
              placeholder="R$ 0,00"
              value={preco}
              onChange={(val) => setPreco(val)}
              className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="categoria">
              Categoria <span className="text-red-500">*</span>
            </Label>
            <Input
              id="categoria"
              placeholder="Ex: Eletrodomésticos"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Sugestões rápidas de categoria */}
        <div className="-mt-1 flex flex-wrap gap-1.5">
          {CATEGORY_SUGGESTIONS.map((sug) => (
            <button
              key={sug}
              type="button"
              onClick={() => setCategoria(sug)}
              className={`cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                categoria.toLowerCase() === sug.toLowerCase()
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {sug}
            </button>
          ))}
        </div>

        {/* Link do Produto */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="link_produto" className="flex items-center gap-1.5">
            <span>Link da Loja / Produto</span>
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              (opcional)
            </span>
          </Label>
          <div className="relative">
            <Input
              id="link_produto"
              type="url"
              placeholder="https://..."
              value={linkProduto}
              onChange={(e) => setLinkProduto(e.target.value)}
              className="pr-8"
            />
            {linkProduto && (
              <a
                href={linkProduto}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                title="Testar link"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>

        {/* Foto do Produto (URL ou Arquivo) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="foto_url" className="flex items-center gap-1.5">
              <span>Foto / Imagem do Produto</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                (WebP, JPG, PNG)
              </span>
            </Label>
            {fotoUrl && (
              <button
                type="button"
                onClick={() => {
                  setFotoUrl('');
                  setImageError(false);
                }}
                className="cursor-pointer text-xs text-slate-500 hover:text-red-500"
              >
                Remover foto
              </button>
            )}
          </div>

          <Input
            id="foto_url"
            type="text"
            placeholder="Cole a URL da foto (ex: https://.../foto.webp)"
            value={fotoUrl.startsWith('data:') ? '[Arquivo de imagem carregado]' : fotoUrl}
            onChange={(e) => {
              setFotoUrl(e.target.value);
              setImageError(false);
            }}
            disabled={fotoUrl.startsWith('data:')}
          />

          <div className="flex items-center gap-2">
            <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
              ou envie um arquivo:
            </span>
            <input
              type="file"
              id="foto_file"
              accept="image/*, image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    setFotoUrl(reader.result);
                    setImageError(false);
                  }
                };
                reader.readAsDataURL(file);
              }}
              className="max-w-full cursor-pointer text-xs text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-indigo-500/15 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-indigo-600 hover:file:bg-indigo-500/25 dark:text-slate-400 dark:file:text-indigo-300"
            />
          </div>
        </div>

        {/* Live Preview da Imagem */}
        {fotoUrl && !imageError && (
          <div className="flex items-center gap-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white p-1 dark:border-slate-700">
              <img
                src={fotoUrl}
                alt="Preview do produto"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
                onError={() => setImageError(true)}
              />
            </div>
            <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
              <p className="font-medium text-slate-900 dark:text-slate-100">Prévia da imagem</p>
              <p className="line-clamp-1 break-all">
                {fotoUrl.startsWith('data:') ? 'Imagem carregada localmente' : fotoUrl}
              </p>
            </div>
          </div>
        )}

        {fotoUrl && imageError && (
          <p className="flex items-center gap-1 text-xs text-amber-500">
            <ImageIcon className="h-3.5 w-3.5" />
            Não foi possível carregar o preview desta imagem (verifique o link).
          </p>
        )}

        <div className="mt-2 flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEditing ? 'Salvar Alterações' : 'Adicionar Item'}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

/* ---------- Modal Converter em Lançamento ---------- */
function ConvertPurchaseModal({ item, categories, accounts, creditCards, onClose, onConverted }) {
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
      await onConverted?.();
    } catch (err) {
      setError(err.message || 'Erro ao converter em lançamento.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogShell
      open={Boolean(item)}
      onClose={saving ? undefined : onClose}
      title="Converter em Lançamento"
      description={`${item.title} • Estimado: ${formatCurrency(item.estimated_price)}`}
      maxWidthClass="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="conv-amount">Valor Real (R$)</Label>
            <CurrencyCalculatorInput
              id="conv-amount"
              name="amount"
              value={form.amount}
              onChange={(val) => setForm((p) => ({ ...p, amount: val }))}
              className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conv-date">Data</Label>
            <Input
              id="conv-date"
              type="date"
              value={form.date}
              onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="conv-source">Conta ou Cartão</Label>
          <Select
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
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="conv-cat">Categoria</Label>
            <Select
              id="conv-cat"
              value={form.category_id}
              onChange={(e) => setForm((p) => ({ ...p, category_id: e.target.value }))}
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="conv-pm">Pagamento</Label>
            <Select
              id="conv-pm"
              value={form.payment_method}
              onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value }))}
            >
              <option value="">Não informado</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm.value} value={pm.value}>
                  {pm.label}
                </option>
              ))}
            </Select>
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
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Input
                type="number"
                min="2"
                max="120"
                value={form.installment_total}
                onChange={(e) => setForm((p) => ({ ...p, installment_total: e.target.value }))}
                placeholder="Parcelas"
              />
              <Select
                value={form.amount_mode}
                onChange={(e) => setForm((p) => ({ ...p, amount_mode: e.target.value }))}
              >
                <option value="total">Valor é total</option>
                <option value="installment">Valor é da parcela</option>
              </Select>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="bg-emerald-600 text-white hover:bg-emerald-500"
          >
            {saving ? 'Convertendo...' : 'Confirmar Compra'}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

/* ---------- 1:1 port of wishlist-page.tsx ---------- */
export default function FuturePurchasesPage({
  categories,
  accounts,
  creditCards,
  refreshKey,
  onChanged,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState('price_desc');
  const [verFinalizadas, setVerFinalizadas] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [convertItem, setConvertItem] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.getFuturePurchases({ status: 'all', sort: 'recent' });
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar compras futuras.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const currentViewItems = useMemo(() => {
    const targetStatus = verFinalizadas ? 'purchased' : 'planned';
    return items.filter((item) => (item.status || 'planned') === targetStatus);
  }, [items, verFinalizadas]);

  const categoryOptions = useMemo(() => {
    const set = new Set();
    for (const item of currentViewItems) {
      const cat = (item.category_label || item.category_name || '').trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [currentViewItems]);

  const filteredAndSortedItems = useMemo(() => {
    let result = [...currentViewItems];

    if (selectedCategory !== 'all') {
      result = result.filter((item) => {
        const cat = (item.category_label || item.category_name || '').trim() || 'Sem categoria';
        return cat.toLowerCase() === selectedCategory.toLowerCase();
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter((item) => {
        const cat = (item.category_label || item.category_name || '').toLowerCase();
        return (
          (item.title || '').toLowerCase().includes(q) ||
          cat.includes(q)
        );
      });
    }

    result.sort((a, b) => {
      const priceA = Number(a.estimated_price) || 0;
      const priceB = Number(b.estimated_price) || 0;
      switch (sortBy) {
        case 'price_desc':
          return priceB - priceA;
        case 'price_asc':
          return priceA - priceB;
        case 'recent': {
          const dA = a.created_at ? new Date(a.created_at).getTime() : 0;
          const dB = b.created_at ? new Date(b.created_at).getTime() : 0;
          return dB - dA;
        }
        case 'oldest': {
          const dA = a.created_at ? new Date(a.created_at).getTime() : 0;
          const dB = b.created_at ? new Date(b.created_at).getTime() : 0;
          return dA - dB;
        }
        default:
          return 0;
      }
    });

    return result;
  }, [currentViewItems, selectedCategory, search, sortBy]);

  async function handleStatusChange(item, nextStatus) {
    try {
      setError('');
      await api.updateFuturePurchase(item.id, { status: nextStatus });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar status da compra.');
    }
  }

  async function handleDelete(item) {
    try {
      setError('');
      await api.deleteFuturePurchase(item.id);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Erro ao excluir item.');
    }
  }

  function handleOpenCreate() {
    setEditingItem(null);
    setDialogOpen(true);
  }

  function handleEdit(item) {
    setEditingItem(item);
    setDialogOpen(true);
  }

  const ActiveSortIcon = SORT_LABELS[sortBy]?.icon || ArrowUpDown;

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Cabeçalho da Página */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Compras Futuras
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Wishlist e enxoval: organize itens desejados, fotos, links e acompanhe o total estimado.
          </p>
        </div>

        <Button onClick={handleOpenCreate} className="gap-1.5 self-start sm:self-auto">
          <Plus className="h-4 w-4" />
          <span>Adicionar Item</span>
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Painel de Totais e Categorias */}
      <WishlistSummary
        items={currentViewItems}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        title={verFinalizadas ? 'Total em Compras Finalizadas' : 'Valor Total Estimado'}
      />

      {/* Barra de Filtros e Ordenação */}
      <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Buscar por nome ou categoria..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botão de Alternância exatamente ao lado esquerdo do filtro de categorias */}
          <Button
            variant={verFinalizadas ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setVerFinalizadas((prev) => !prev);
              setSelectedCategory('all');
            }}
            className="h-9 gap-1.5 text-xs font-medium"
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
          </Button>

          {/* Dropdown de Categorias */}
          {categoryOptions.length > 0 && (
            <DropdownMenu
              align="right"
              trigger={
                <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                  <Filter className="h-3.5 w-3.5" />
                  <span>
                    {selectedCategory === 'all' ? 'Todas as Categorias' : selectedCategory}
                  </span>
                </Button>
              }
              items={[
                {
                  key: 'all',
                  label: 'Todas as Categorias',
                  active: selectedCategory === 'all',
                  onClick: () => setSelectedCategory('all'),
                },
                ...categoryOptions.map((cat) => ({
                  key: cat,
                  label: cat,
                  active: selectedCategory === cat,
                  onClick: () => setSelectedCategory(cat),
                })),
              ]}
            />
          )}

          {/* Dropdown de Ordenação Dinâmica */}
          <DropdownMenu
            align="right"
            trigger={
              <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                <ActiveSortIcon className="h-3.5 w-3.5" />
                <span>{SORT_LABELS[sortBy].label}</span>
              </Button>
            }
            items={[
              {
                key: 'price_desc',
                label: 'Preço: Maior para Menor',
                icon: ArrowDown,
                active: sortBy === 'price_desc',
                onClick: () => setSortBy('price_desc'),
              },
              {
                key: 'price_asc',
                label: 'Preço: Menor para Maior',
                icon: ArrowUp,
                active: sortBy === 'price_asc',
                onClick: () => setSortBy('price_asc'),
              },
              {
                key: 'recent',
                label: 'Mais Recentes',
                icon: ArrowDownWideNarrow,
                active: sortBy === 'recent',
                onClick: () => setSortBy('recent'),
              },
              {
                key: 'oldest',
                label: 'Mais Antigos',
                icon: ArrowUpNarrowWide,
                active: sortBy === 'oldest',
                onClick: () => setSortBy('oldest'),
              },
            ]}
          />
        </div>
      </div>

      {/* Grid de Itens */}
      {loading ? (
        <Card className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Carregando compras futuras...
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            media={<ShoppingBag className="h-6 w-6" />}
            title="Nenhum item na sua lista de Compras Futuras"
            description="Comece cadastrando itens que você deseja adquirir, como eletrodomésticos, móveis ou utensílios de cozinha."
            className="my-6"
          >
            <Button onClick={handleOpenCreate}>
              <Plus className="h-4 w-4" />
              Adicionar Primeiro Item
            </Button>
          </EmptyState>
        </Card>
      ) : currentViewItems.length === 0 ? (
        <Card className="border-dashed p-12 text-center">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {verFinalizadas
              ? 'Nenhuma compra finalizada até o momento.'
              : 'Todas as compras da lista foram finalizadas!'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            {verFinalizadas
              ? "Ao marcar um item como 'Comprada', ele sairá da vitrine principal e aparecerá nesta lista."
              : 'Você concluiu todos os itens desejados ou ainda não adicionou novos itens.'}
          </p>
          <div className="mt-4">
            {verFinalizadas ? (
              <Button variant="outline" size="sm" onClick={() => setVerFinalizadas(false)}>
                <Clock className="h-3.5 w-3.5" />
                Ver Itens Pendentes
              </Button>
            ) : (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus className="h-4 w-4" />
                Adicionar Novo Item
              </Button>
            )}
          </div>
        </Card>
      ) : filteredAndSortedItems.length === 0 ? (
        <Card className="border-dashed p-12 text-center">
          <Search className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Nenhum item encontrado para os filtros selecionados.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tente buscar por outro termo ou limpar os filtros de categoria.
          </p>
          <div className="mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setSelectedCategory('all');
              }}
            >
              Limpar Filtros
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredAndSortedItems.map((item) => (
            <WishlistCard
              key={item.id}
              item={item}
              onEdit={handleEdit}
              onConvert={setConvertItem}
              onDelete={handleDelete}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      )}

      {/* Modal de Cadastro / Edição */}
      <WishlistDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        item={editingItem}
        onSaved={async () => {
          await load();
          onChanged?.();
        }}
      />

      {/* Modal de Conversão para Lançamento */}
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
