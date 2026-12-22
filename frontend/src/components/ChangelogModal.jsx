import { useEffect, useState } from 'react';
import { ScrollText, X, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';

function renderMarkdownLines(content) {
  const lines = String(content || '').split(/\r?\n/);
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={idx} className="h-2" />;
    }
    if (trimmed === '---') {
      return <hr key={idx} className="my-3 border-slate-200 dark:border-slate-800" />;
    }
    if (trimmed.startsWith('## ')) {
      return (
        <h3
          key={idx}
          className="mt-4 text-sm font-bold text-indigo-600 dark:text-indigo-300"
        >
          {trimmed.slice(3)}
        </h3>
      );
    }
    if (trimmed.startsWith('### ')) {
      return (
        <h4
          key={idx}
          className="mt-2.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300"
        >
          {trimmed.slice(4)}
        </h4>
      );
    }
    if (trimmed.startsWith('# ')) {
      return (
        <h2 key={idx} className="text-base font-bold text-slate-900 dark:text-slate-100">
          {trimmed.slice(2)}
        </h2>
      );
    }
    if (trimmed.startsWith('- ')) {
      return (
        <p key={idx} className="flex gap-2 pl-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500/70" />
          <span>{trimmed.slice(2).replace(/\*\*/g, '').replace(/`/g, '')}</span>
        </p>
      );
    }
    return (
      <p key={idx} className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        {trimmed.replace(/\*\*/g, '').replace(/`/g, '')}
      </p>
    );
  });
}

export default function ChangelogModal({ isOpen, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .getChangelog()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Erro ao carregar o changelog.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <ScrollText className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Histórico de Versões (Changelog)</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Novidades e mudanças técnicas registradas em docs/CHANGELOG.md.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              Carregando changelog...
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <div className="space-y-1">{renderMarkdownLines(data?.content)}</div>
          )}
        </div>
      </div>
    </div>
  );
}
