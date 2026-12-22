import { useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  Database,
  FileJson,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api';

export default function BackupModal({ isOpen, onClose, onRestored }) {
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);
  const [pendingPayload, setPendingPayload] = useState(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  if (!isOpen) return null;

  function resetState() {
    setPendingPayload(null);
    setPendingFileName('');
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleClose() {
    resetState();
    setSuccess(null);
    onClose();
  }

  async function handleFileSelect(e) {
    setError('');
    setSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed?.data ||
        !Array.isArray(parsed.data.categories) ||
        !Array.isArray(parsed.data.tasks) ||
        !Array.isArray(parsed.data.daily_routines) ||
        !Array.isArray(parsed.data.routine_logs)
      ) {
        setError('Arquivo inválido. Selecione um backup JSON exportado pelo Rotina.');
        return;
      }
      setPendingPayload(parsed);
      setPendingFileName(file.name);
    } catch {
      setError('Não foi possível ler o arquivo JSON selecionado.');
    }
  }

  async function handleConfirmRestore() {
    if (!pendingPayload) return;
    setError('');
    try {
      setImporting(true);
      const res = await api.importBackup(pendingPayload);
      setSuccess(res);
      resetState();
      onRestored?.();
    } catch (err) {
      setError(err.message || 'Falha ao restaurar backup.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Database className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Backup &amp; Restauração
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Exporte ou restaure todos os dados locais do SQLite.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{success.message}</span>
              </div>
              {success.counts && (
                <p className="mt-1 text-xs opacity-90">
                  {success.counts.categories} categorias • {success.counts.tasks} registros •{' '}
                  {success.counts.transactions || 0} lançamentos • {success.counts.accounts || 0}{' '}
                  contas • {success.counts.daily_routines} rotinas
                </p>
              )}
            </div>
          )}

          {/* Export Section */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Exportar dados
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a
                href={api.getBackupExportUrl()}
                download
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                <FileJson className="h-4 w-4" />
                Baixar Backup (.json)
              </a>
              <a
                href={api.getBackupSqliteUrl()}
                download
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
                Baixar SQLite (.sqlite)
              </a>
            </div>
          </div>

          {/* Import Section */}
          <div className="space-y-3 rounded-xl border border-amber-300/60 bg-amber-50/60 p-4 dark:border-amber-800/50 dark:bg-amber-950/20">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Restaurar de arquivo JSON
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Atenção: restaurar substitui os registros atuais pelos dados do arquivo.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelect}
              className="block w-full cursor-pointer rounded-xl border border-slate-300 bg-white text-xs text-slate-700 file:mr-3 file:border-0 file:bg-slate-200 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
            />

            {pendingPayload && (
              <div className="space-y-3 rounded-xl border border-amber-400/60 bg-white p-3 dark:border-amber-700/60 dark:bg-slate-900">
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  Arquivo selecionado: <strong>{pendingFileName}</strong> (
                  {pendingPayload.data.tasks.length} registros,{' '}
                  {pendingPayload.data.daily_routines.length} rotinas)
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={resetState}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleConfirmRestore}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {importing ? 'Restaurando...' : 'Confirmar Restauração'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
