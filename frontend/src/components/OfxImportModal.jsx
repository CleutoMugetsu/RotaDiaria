import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import { formatDate } from '../lib/constants';

const MAX_OFX_BYTES = 5 * 1024 * 1024;

export default function OfxImportModal({
  accounts = [],
  creditCards = [],
  categories = [],
  onClose,
  onImported,
}) {
  const { maskCurrency } = usePrivacy();
  const [step, setStep] = useState('upload'); // 'upload' | 'preview' | 'done'
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');

  // Preview state
  const [previewMeta, setPreviewMeta] = useState(null);
  const [items, setItems] = useState([]);
  const [targetType, setTargetType] = useState(accounts.length > 0 ? 'account' : 'credit_card');
  const [targetId, setTargetId] = useState(
    accounts[0] ? String(accounts[0].id) : creditCards[0] ? String(creditCards[0].id) : ''
  );
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [result, setResult] = useState(null);

  const fileInputRef = useRef(null);

  const selectedCount = useMemo(
    () => items.filter((it) => it.selected).length,
    [items]
  );

  const newItemsCount = useMemo(
    () => items.filter((it) => !it.is_duplicate).length,
    [items]
  );

  async function handleFileSelect(file) {
    if (!file) return;
    setError('');

    if (file.size > MAX_OFX_BYTES) {
      setError('O arquivo ultrapassa o limite de 5 MB.');
      return;
    }

    try {
      setLoading(true);
      const data = await api.previewOfxFile(file);
      setPreviewMeta({
        fileName: file.name,
        source_type: data.source_type,
        bank_name: data.bank_name,
        account_number: data.account_number,
        period: data.period,
        total_found: data.total_found,
        duplicates_count: data.duplicates_count,
      });

      const suggestedType = data.source_type === 'credit_card' ? 'credit_card' : 'account';
      if (suggestedType === 'credit_card' && creditCards.length > 0) {
        setTargetType('credit_card');
        setTargetId(String(creditCards[0].id));
      } else if (accounts.length > 0) {
        setTargetType('account');
        setTargetId(String(accounts[0].id));
      } else if (creditCards.length > 0) {
        setTargetType('credit_card');
        setTargetId(String(creditCards[0].id));
      } else {
        setTargetType(suggestedType);
        setTargetId('');
      }

      setItems(
        (data.items || []).map((it, idx) => ({
          ...it,
          _key: `${it.external_id || 'row'}-${idx}`,
          selected: !it.is_duplicate,
          category_id: '',
        }))
      );
      setStep('preview');
    } catch (err) {
      setError(err.message || 'Erro ao analisar arquivo OFX.');
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleTargetTypeChange(nextType) {
    setTargetType(nextType);
    if (nextType === 'account') {
      setTargetId(accounts[0] ? String(accounts[0].id) : '');
    } else {
      setTargetId(creditCards[0] ? String(creditCards[0].id) : '');
    }
  }

  function updateItem(key, patch) {
    setItems((prev) => prev.map((it) => (it._key === key ? { ...it, ...patch } : it)));
  }

  function handleSelectAllNew(checked) {
    setItems((prev) =>
      prev.map((it) => (it.is_duplicate ? it : { ...it, selected: checked }))
    );
  }

  function handleApplyBulkCategory() {
    if (!bulkCategoryId) return;
    setItems((prev) =>
      prev.map((it) => (it.selected ? { ...it, category_id: bulkCategoryId } : it))
    );
  }

  async function handleCommit() {
    setError('');
    if (!targetId) {
      setError(
        targetType === 'account'
          ? 'Selecione uma conta de destino.'
          : 'Selecione um cartão de crédito de destino.'
      );
      return;
    }

    const chosen = items.filter((it) => it.selected);
    if (chosen.length === 0) {
      setError('Selecione ao menos um lançamento para importar.');
      return;
    }

    try {
      setCommitting(true);
      const res = await api.commitOfxImport({
        target_type: targetType,
        target_id: Number(targetId),
        items: chosen.map((it) => ({
          external_id: it.external_id,
          date: it.date,
          description: it.description.trim(),
          amount: it.amount,
          type: it.type,
          category_id: it.category_id ? Number(it.category_id) : null,
        })),
      });
      setResult(res);
      setStep('done');
    } catch (err) {
      setError(err.message || 'Falha ao importar lançamentos.');
    } finally {
      setCommitting(false);
    }
  }

  const destOptions = targetType === 'account' ? accounts : creditCards;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          if (step === 'done') onImported?.();
          else onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-indigo-500" />
            <div>
              <h2 className="text-base font-semibold">Importar Extrato OFX</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {step === 'upload' && 'Suporte a extratos bancários e faturas de cartão (.ofx).'}
                {step === 'preview' && 'Revise os lançamentos encontrados antes de importar.'}
                {step === 'done' && 'Importação concluída com sucesso.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (step === 'done' ? onImported?.() : onClose())}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Upload */}
          {step === 'upload' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (!loading && e.dataTransfer.files?.[0]) {
                  handleFileSelect(e.dataTransfer.files[0]);
                }
              }}
              onClick={() => {
                if (!loading) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !loading) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition ${
                dragActive
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-950/20'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".ofx,.qfx,text/plain,application/x-ofx"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files?.[0])}
              />
              {loading ? (
                <>
                  <Loader2 className="h-9 w-9 animate-spin text-indigo-500" />
                  <p className="mt-3 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                    Analisando extrato OFX...
                  </p>
                </>
              ) : (
                <>
                  <Upload className="h-9 w-9 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Clique ou arraste seu arquivo .OFX aqui
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Compatível com Nubank, Inter, Itaú, Bradesco, C6 e outros (UTF-8 / Latin1 • máx. 5 MB)
                  </p>
                </>
              )}
            </div>
          )}

          {/* Step 2: Review & Confirm */}
          {step === 'preview' && previewMeta && (
            <div className="space-y-4">
              {/* Detected summary */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Banco / Origem
                  </p>
                  <p className="mt-0.5 text-sm font-semibold">
                    {previewMeta.bank_name || 'Desconhecido'}
                    {previewMeta.source_type === 'credit_card' ? ' (Cartão)' : ' (Conta)'}
                  </p>
                  {previewMeta.account_number && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Conta/Final: {previewMeta.account_number}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Período
                  </p>
                  <p className="mt-0.5 text-sm font-semibold">
                    {previewMeta.period
                      ? `${formatDate(previewMeta.period.from)} – ${formatDate(previewMeta.period.to)}`
                      : 'Detectado por item'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Lançamentos
                  </p>
                  <p className="mt-0.5 text-sm font-semibold">
                    {previewMeta.total_found} encontrado(s)
                    {previewMeta.duplicates_count > 0 && (
                      <span className="ml-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                        ({previewMeta.duplicates_count} já importado(s))
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Destination selector */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/40 md:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Tipo de destino
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleTargetTypeChange('account')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                        targetType === 'account'
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Landmark className="h-3.5 w-3.5" />
                      Conta
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTargetTypeChange('credit_card')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                        targetType === 'credit_card'
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Cartão
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ofx-target-id"
                    className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    {targetType === 'account' ? 'Conta de destino' : 'Cartão de destino'}
                  </label>
                  <select
                    id="ofx-target-id"
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">Selecione...</option>
                    {destOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Bulk category helper */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={
                      newItemsCount > 0 &&
                      items.filter((it) => !it.is_duplicate).every((it) => it.selected)
                    }
                    onChange={(e) => handleSelectAllNew(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                  />
                  Selecionar todos os novos ({selectedCount} marcado(s))
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkCategoryId}
                    onChange={(e) => setBulkCategoryId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                    aria-label="Categoria para aplicar em lote"
                  >
                    <option value="">Categoria em lote...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkCategoryId || selectedCount === 0}
                    onClick={handleApplyBulkCategory}
                    className="rounded-lg bg-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-300 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Aplicar aos selecionados
                  </button>
                </div>
              </div>

              {/* Items list */}
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                {items.map((it) => {
                  const isIncome = it.type === 'income';
                  return (
                    <div
                      key={it._key}
                      className={`grid grid-cols-1 items-center gap-2.5 rounded-xl border p-3 sm:grid-cols-[auto_90px_1fr_150px_110px] ${
                        it.is_duplicate
                          ? 'border-slate-200 bg-slate-100/60 opacity-70 dark:border-slate-800 dark:bg-slate-950/30'
                          : it.selected
                          ? 'border-indigo-300 bg-indigo-50/40 dark:border-indigo-800/70 dark:bg-indigo-950/20'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={it.selected}
                        onChange={(e) => updateItem(it._key, { selected: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                        aria-label={`Selecionar ${it.description}`}
                      />

                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {formatDate(it.date)}
                      </span>

                      <div className="min-w-0 space-y-1">
                        <input
                          type="text"
                          value={it.description}
                          onChange={(e) => updateItem(it._key, { description: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                        />
                        {it.is_duplicate && (
                          <span className="inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Já importado
                          </span>
                        )}
                      </div>

                      <select
                        value={it.category_id}
                        onChange={(e) => updateItem(it._key, { category_id: e.target.value })}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                        aria-label={`Categoria de ${it.description}`}
                      >
                        <option value="">Sem categoria</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <span
                        className={`text-right text-xs font-bold tabular-nums ${
                          isIncome
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {maskCurrency(it.amount, { signed: true, isIncome })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3: Done */}
          {step === 'done' && result && (
            <div className="rounded-2xl border border-emerald-300/60 bg-emerald-50/60 px-6 py-10 text-center dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h3 className="mt-3 text-lg font-bold text-emerald-800 dark:text-emerald-200">
                Extrato importado!
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                <strong>{result.imported_count}</strong> lançamento(s) adicionado(s)
                {result.skipped_duplicates > 0
                  ? ` e ${result.skipped_duplicates} duplicata(s) ignorada(s).`
                  : '.'}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            {step === 'preview' && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep('upload');
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Trocar arquivo
              </button>
            )}
          </div>

          <div className="flex gap-2">
            {step !== 'done' && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancelar
              </button>
            )}
            {step === 'preview' && (
              <button
                type="button"
                disabled={committing || selectedCount === 0}
                onClick={handleCommit}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              >
                {committing
                  ? 'Importando...'
                  : `Importar ${selectedCount} lançamento(s)`}
              </button>
            )}
            {step === 'done' && (
              <button
                type="button"
                onClick={() => onImported?.()}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Concluir
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
