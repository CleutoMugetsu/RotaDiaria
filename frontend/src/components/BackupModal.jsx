import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  Upload,
  Database,
  FileJson,
  AlertCircle,
  CheckCircle2,
  HardDrive,
  RefreshCw,
  Trash2,
  Loader2,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatFileSize } from '../lib/constants';

function formatSnapshotDate(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export default function BackupModal({ isOpen, onClose, onRestored, isAdmin = false }) {
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);
  const [pendingPayload, setPendingPayload] = useState(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  // Admin automatic server backups state
  const [autoData, setAutoData] = useState(null);
  const [loadingAuto, setLoadingAuto] = useState(false);
  const [runningSnapshot, setRunningSnapshot] = useState(false);
  const [busySnapshot, setBusySnapshot] = useState(null);
  const [snapshotNotice, setSnapshotNotice] = useState('');

  const loadAutoBackups = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setLoadingAuto(true);
      const data = await api.getAutoBackups();
      setAutoData(data || null);
    } catch (err) {
      setError(err.message || 'Erro ao carregar backups automáticos.');
    } finally {
      setLoadingAuto(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isOpen && isAdmin) {
      setSnapshotNotice('');
      loadAutoBackups();
    }
  }, [isOpen, isAdmin, loadAutoBackups]);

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
    setSnapshotNotice('');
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

  async function handleRunSnapshot() {
    setError('');
    setSnapshotNotice('');
    try {
      setRunningSnapshot(true);
      const res = await api.runAutoBackup();
      setSnapshotNotice(
        `Snapshot gerado: ${res.backup?.filename || 'OK'}${
          res.pruned_count > 0 ? ` (${res.pruned_count} antigo(s) removido(s))` : ''
        }.`
      );
      await loadAutoBackups();
    } catch (err) {
      setError(err.message || 'Erro ao gerar snapshot.');
    } finally {
      setRunningSnapshot(false);
    }
  }

  async function handleDownloadSnapshot(filename) {
    setError('');
    try {
      setBusySnapshot(filename);
      const blob = await api.fetchAutoBackupBlob(filename);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message || 'Erro ao baixar snapshot.');
    } finally {
      setBusySnapshot(null);
    }
  }

  async function handleDeleteSnapshot(filename) {
    if (!window.confirm(`Excluir o snapshot "${filename}" do servidor?`)) return;
    setError('');
    setSnapshotNotice('');
    try {
      setBusySnapshot(filename);
      await api.deleteAutoBackup(filename);
      await loadAutoBackups();
    } catch (err) {
      setError(err.message || 'Erro ao excluir snapshot.');
    } finally {
      setBusySnapshot(null);
    }
  }

  const snapshots = autoData?.backups || [];
  const cfg = autoData?.config;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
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

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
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

          {/* Admin-only: Automatic Server Backups */}
          {isAdmin && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    <HardDrive className="h-3.5 w-3.5 text-indigo-500" />
                    Backups Automáticos no Servidor
                  </p>
                  {cfg && (
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {cfg.enabled
                        ? `Ativo • a cada ${cfg.interval_hours}h • mantém ${cfg.keep_count} cópias`
                        : 'Agendador desabilitado via .env'}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loadingAuto}
                    onClick={loadAutoBackups}
                    className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    title="Atualizar lista"
                    aria-label="Atualizar lista de snapshots"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingAuto ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    disabled={runningSnapshot}
                    onClick={handleRunSnapshot}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
                  >
                    {runningSnapshot ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Database className="h-3.5 w-3.5" />
                    )}
                    Gerar Snapshot Agora
                  </button>
                </div>
              </div>

              {snapshotNotice && (
                <div className="rounded-lg border border-emerald-300/60 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {snapshotNotice}
                </div>
              )}

              {loadingAuto && !autoData ? (
                <p className="py-4 text-center text-xs text-slate-500">Carregando snapshots...</p>
              ) : snapshots.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  Nenhum snapshot salvo em <code>./data/backups/</code> ainda.
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {snapshots.map((snap) => {
                    const isBusy = busySnapshot === snap.filename;
                    return (
                      <div
                        key={snap.filename}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                            {snap.filename}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatSnapshotDate(snap.created_at)} • {formatFileSize(snap.size_bytes)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownloadSnapshot(snap.filename)}
                            className="rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300"
                            title="Baixar snapshot"
                            aria-label={`Baixar ${snap.filename}`}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteSnapshot(snap.filename)}
                            className="rounded-md p-1.5 text-slate-500 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            title="Excluir snapshot"
                            aria-label={`Excluir ${snap.filename}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
