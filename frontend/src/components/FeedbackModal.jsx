import { useEffect } from 'react';
import { MessageSquareHeart, X, ShieldCheck, ExternalLink, Layers } from 'lucide-react';

export default function FeedbackModal({ isOpen, onClose }) {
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
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <MessageSquareHeart className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Sobre &amp; Feedback</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Rotina v2.2</p>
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

        <div className="space-y-4 p-6 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <Layers className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
            <p className="text-xs leading-relaxed">
              Aplicação pessoal e multiusuário para gestão integrada de{' '}
              <strong>Rotina Diária</strong>, <strong>Chamados</strong>, <strong>Calendário</strong>,{' '}
              <strong>Financeiro</strong> e <strong>Compras Futuras</strong>.
            </p>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-emerald-300/60 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
              <strong>100% offline &amp; self-hosted:</strong> nenhum dado financeiro ou pessoal é
              enviado para servidores externos. Tudo permanece salvo no seu SQLite local.
            </p>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Encontrou algum bug ou quer sugerir uma melhoria? Registre uma issue diretamente no
            repositório do projeto:
          </p>

          <a
            href="https://github.com/CleutoMugetsu/RotaDiaria/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir Issues no GitHub
          </a>
        </div>
      </div>
    </div>
  );
}
