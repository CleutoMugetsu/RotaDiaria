import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  MessageSquare,
  Send,
  Repeat,
  Wallet,
  Link2,
  Paperclip,
  Upload,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { api } from '../lib/api';
import { parseCurrencyInput } from '../lib/calculator';
import CurrencyCalculatorInput from './CurrencyCalculatorInput';
import {
  PRIORITY_LIST,
  STATUS_LIST,
  formatFileSize,
  isPaymentCategoryOrType,
} from '../lib/constants';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PREVIEWABLE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const ACCEPTED_EXTENSIONS = '.png,.jpg,.jpeg,.webp,.pdf,.txt,.csv,.docx,.xlsx';

const EMPTY_FORM = {
  title: '',
  description: '',
  category: 'Casa',
  type: 'ticket',
  priority: 3,
  status: 'open',
  due_date: '',
  amount: '',
  is_paid: false,
  is_recurring: false,
  recurrence_day: '',
  generate_transaction: false,
  transaction_type: 'expense',
  finance_source: '',
};

function inferType(category) {
  if (category === 'Pagamentos') return 'payment';
  if (category === 'Datas Importantes') return 'event';
  return 'ticket';
}

function formatDateTime(value) {
  if (!value) return '';
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export default function TaskModal({
  isOpen,
  onClose,
  onSaved,
  categories,
  accounts = [],
  creditCards = [],
  initialTask = null,
  defaults = null,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [activeTab, setActiveTab] = useState('details');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  // Comments state
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Attachments state
  const [attachments, setAttachments] = useState([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [busyAttachmentId, setBusyAttachmentId] = useState(null);
  const [preview, setPreview] = useState(null); // { attachment, url, mimeType }
  const fileInputRef = useRef(null);

  const isEditing = Boolean(initialTask?.id);

  const closePreview = useCallback(() => {
    setPreview((curr) => {
      if (curr?.url) URL.revokeObjectURL(curr.url);
      return null;
    });
  }, []);

  const loadComments = useCallback(async (taskId) => {
    try {
      setLoadingComments(true);
      const list = await api.getTaskComments(taskId);
      setComments(list || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar acompanhamentos.');
    } finally {
      setLoadingComments(false);
    }
  }, []);

  const loadAttachments = useCallback(async (taskId) => {
    try {
      setLoadingAttachments(true);
      const list = await api.getTaskAttachments(taskId);
      setAttachments(list || []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar anexos.');
    } finally {
      setLoadingAttachments(false);
    }
  }, []);

  const initialTaskId = initialTask?.id ?? null;

  useEffect(() => {
    if (!isOpen) {
      closePreview();
      return;
    }
    setError('');
    setConfirmDelete(false);
    setActiveTab('details');
    setNewComment('');
    setDragActive(false);
    closePreview();

    if (initialTask) {
      setForm({
        title: initialTask.title || '',
        description: initialTask.description || '',
        category: initialTask.category || (categories[0]?.name ?? 'Casa'),
        type: initialTask.type || inferType(initialTask.category),
        priority: initialTask.priority ?? 3,
        status: initialTask.status || 'open',
        due_date: initialTask.due_date ? String(initialTask.due_date).slice(0, 10) : '',
        amount:
          initialTask.amount !== null && initialTask.amount !== undefined
            ? String(initialTask.amount)
            : '',
        is_paid: Boolean(initialTask.is_paid),
        is_recurring: Boolean(initialTask.is_recurring),
        recurrence_day:
          initialTask.recurrence_day !== null && initialTask.recurrence_day !== undefined
            ? String(initialTask.recurrence_day)
            : '',
        generate_transaction: Boolean(initialTask.linked_transaction_id),
        transaction_type: 'expense',
        finance_source: accounts[0] ? `acc:${accounts[0].id}` : '',
      });
      loadComments(initialTask.id);
      loadAttachments(initialTask.id);
    } else {
      const defaultCategory = defaults?.category || categories[0]?.name || 'Casa';
      setComments([]);
      setAttachments([]);
      setForm({
        ...EMPTY_FORM,
        category: defaultCategory,
        type: defaults?.type || inferType(defaultCategory),
        due_date: defaults?.due_date ? String(defaults.due_date).slice(0, 10) : '',
        priority: defaults?.priority ?? 3,
        status: defaults?.status || 'open',
        finance_source: accounts[0] ? `acc:${accounts[0].id}` : '',
      });
    }
    // Only reset modal form/tab when opening or switching to a different task
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTaskId]);

  useEffect(() => () => closePreview(), [closePreview]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        if (preview) {
          closePreview();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose, preview, closePreview]);

  if (!isOpen) return null;

  const isPayment = isPaymentCategoryOrType(form.category, form.type);

  function handleCategoryChange(nextCategory) {
    setForm((prev) => ({
      ...prev,
      category: nextCategory,
      type: inferType(nextCategory),
    }));
  }

  function handlePaymentToggle(nextPaid) {
    setForm((prev) => ({
      ...prev,
      is_paid: nextPaid,
      status: nextPaid ? 'done' : prev.status === 'done' ? 'open' : prev.status,
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!form.title.trim()) {
      setError('Informe um título para o registro.');
      return;
    }

    const numericAmount = form.amount !== '' ? parseCurrencyInput(form.amount) : null;
    if (form.amount !== '' && (!Number.isFinite(numericAmount) || numericAmount < 0)) {
      setError('Informe um valor válido.');
      return;
    }
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      type: form.type,
      priority: Number(form.priority),
      status: isPayment && form.is_paid ? 'done' : form.status,
      due_date: form.due_date || null,
      amount: numericAmount,
      is_paid: isPayment ? Boolean(form.is_paid) : false,
      is_recurring: isPayment ? Boolean(form.is_recurring) : false,
      recurrence_day:
        isPayment && form.is_recurring && form.recurrence_day !== ''
          ? Number(form.recurrence_day)
          : null,
      generate_transaction: Boolean(form.generate_transaction && numericAmount > 0),
      transaction_type: form.transaction_type,
      account_id: form.finance_source.startsWith('acc:')
        ? Number(form.finance_source.slice(4))
        : null,
      credit_card_id: form.finance_source.startsWith('card:')
        ? Number(form.finance_source.slice(5))
        : null,
    };

    try {
      setSaving(true);
      const saved = isEditing
        ? await api.updateTask(initialTask.id, payload)
        : await api.createTask(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao salvar registro.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isEditing) return;
    try {
      setDeleting(true);
      await api.deleteTask(initialTask.id);
      onSaved(null);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao excluir registro.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddComment(e) {
    e.preventDefault();
    if (!isEditing || !newComment.trim()) return;
    setError('');
    try {
      setSendingComment(true);
      const created = await api.createTaskComment(initialTask.id, newComment.trim());
      setComments((prev) => [...prev, created]);
      setNewComment('');
      onSaved?.(initialTask);
    } catch (err) {
      setError(err.message || 'Erro ao adicionar acompanhamento.');
    } finally {
      setSendingComment(false);
    }
  }

  async function handleDeleteComment(commentId) {
    if (!isEditing) return;
    setError('');
    try {
      await api.deleteTaskComment(initialTask.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onSaved?.(initialTask);
    } catch (err) {
      setError(err.message || 'Erro ao excluir acompanhamento.');
    }
  }

  async function handleUploadFiles(fileList) {
    if (!isEditing || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setError('');

    try {
      setUploadingFile(true);
      let uploadedAny = false;
      for (const file of files) {
        if (file.size > MAX_UPLOAD_BYTES) {
          setError(`"${file.name}" ultrapassa o limite de 10 MB.`);
          continue;
        }
        const created = await api.uploadTaskAttachment(initialTask.id, file);
        setAttachments((prev) => [created, ...prev]);
        uploadedAny = true;
      }
      if (uploadedAny) {
        onSaved?.(initialTask);
      }
    } catch (err) {
      setError(err.message || 'Falha ao enviar anexo.');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handlePreviewAttachment(att) {
    setError('');
    try {
      setBusyAttachmentId(att.id);
      const { blob, contentType } = await api.fetchAttachmentBlob(att.id, { inline: true });
      const url = URL.createObjectURL(blob);
      closePreview();
      setPreview({
        attachment: att,
        url,
        mimeType: contentType.split(';')[0].trim().toLowerCase(),
      });
    } catch (err) {
      setError(err.message || 'Erro ao visualizar anexo.');
    } finally {
      setBusyAttachmentId(null);
    }
  }

  async function handleDownloadAttachment(att) {
    setError('');
    try {
      setBusyAttachmentId(att.id);
      const { blob } = await api.fetchAttachmentBlob(att.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = att.original_name || 'anexo';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err.message || 'Erro ao baixar anexo.');
    } finally {
      setBusyAttachmentId(null);
    }
  }

  async function handleDeleteAttachment(att) {
    if (!window.confirm(`Excluir o anexo "${att.original_name}"?`)) return;
    setError('');
    try {
      setBusyAttachmentId(att.id);
      await api.deleteAttachment(att.id);
      setAttachments((prev) => prev.filter((item) => item.id !== att.id));
      if (preview?.attachment?.id === att.id) closePreview();
      onSaved?.(initialTask);
    } catch (err) {
      setError(err.message || 'Erro ao excluir anexo.');
    } finally {
      setBusyAttachmentId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {isEditing ? 'Editar Registro' : 'Novo Registro'}
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {isEditing ? `ID #${initialTask.id}` : 'Chamado, data importante ou pagamento'}
              </span>
              {initialTask?.linked_transaction_id && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <Link2 className="h-3 w-3" />
                  Lançamento #{initialTask.linked_transaction_id}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isEditing && (
          <div className="flex border-b border-slate-200 px-6 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                activeTab === 'details'
                  ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Detalhes
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('comments')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                activeTab === 'comments'
                  ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Acompanhamentos
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {comments.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('attachments')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                activeTab === 'attachments'
                  ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Paperclip className="h-3.5 w-3.5" />
              Anexos
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {attachments.length}
              </span>
            </button>
          </div>
        )}

        {activeTab === 'attachments' && isEditing ? (
          <div className="flex max-h-[75vh] flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (!uploadingFile) handleUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => {
                  if (!uploadingFile) fileInputRef.current?.click();
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !uploadingFile) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-950/20'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_EXTENSIONS}
                  multiple
                  className="hidden"
                  onChange={(e) => handleUploadFiles(e.target.files)}
                />
                {uploadingFile ? (
                  <>
                    <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
                    <p className="mt-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                      Enviando arquivo(s)...
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Clique ou arraste arquivos aqui
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      PNG, JPG, WEBP, PDF, TXT, CSV, DOCX ou XLSX • Máx. 10 MB por arquivo
                    </p>
                  </>
                )}
              </div>

              {/* Attachments List */}
              {loadingAttachments ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Carregando anexos...
                </p>
              ) : attachments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
                  <Paperclip className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                    Nenhum anexo neste chamado
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Envie comprovantes, orçamentos, notas fiscais ou fotos.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {attachments.map((att) => {
                    const mimeBase = String(att.mime_type || '').toLowerCase().split(';')[0].trim();
                    const canPreview = PREVIEWABLE_MIMES.has(mimeBase);
                    const isImage = mimeBase.startsWith('image/');
                    const isBusy = busyAttachmentId === att.id;
                    return (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            {isImage ? (
                              <ImageIcon className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                              {att.original_name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatFileSize(att.size_bytes)} • {formatDateTime(att.created_at)}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {canPreview && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePreviewAttachment(att)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                              title="Visualizar anexo"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownloadAttachment(att)}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            title="Baixar anexo"
                            aria-label={`Baixar ${att.original_name}`}
                          >
                            <Download className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteAttachment(att)}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            title="Excluir anexo"
                            aria-label={`Excluir ${att.original_name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50/70 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : activeTab === 'comments' && isEditing ? (
          <div className="flex max-h-[75vh] flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {loadingComments ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Carregando acompanhamentos...
                </p>
              ) : comments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                  <MessageSquare className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                    Nenhum acompanhamento ainda
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Registre atualizações, protocolos ou observações deste chamado.
                  </p>
                </div>
              ) : (
                comments.map((cm) => (
                  <div
                    key={cm.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {formatDateTime(cm.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(cm.id)}
                        className="rounded-md p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        title="Excluir acompanhamento"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200">
                      {cm.content}
                    </p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddComment}
              className="border-t border-slate-200 bg-slate-50/70 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/40"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Adicionar atualização estilo GLPI..."
                  className="flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !newComment.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar
                </button>
              </div>
            </form>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex max-h-[80vh] flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Título *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Ex.: Trocar lâmpada da sala, Pagar energia..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Categoria *
                </label>
                <select
                  value={form.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Tipo
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="ticket">Chamado (Ticket)</option>
                  <option value="event">Data Importante</option>
                  <option value="payment">Pagamento</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Prioridade
                </label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {PRIORITY_LIST.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.value} - {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setForm((p) => ({
                      ...p,
                      status: nextStatus,
                      is_paid: isPayment ? nextStatus === 'done' : p.is_paid,
                    }));
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {STATUS_LIST.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Prazo / Data
                </label>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Financeiro Integration (available for ANY task/ticket) */}
            <div className="space-y-3.5 rounded-xl border border-amber-300/60 bg-amber-50/70 p-4 dark:border-amber-700/40 dark:bg-amber-950/20">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  <Wallet className="h-3.5 w-3.5" />
                  Integração Financeira (opcional)
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">
                    Valor (R$)
                  </label>
                  <CurrencyCalculatorInput
                    value={form.amount}
                    onChange={(nextVal) => setForm((p) => ({ ...p, amount: nextVal }))}
                    placeholder="0,00 ou 45,50 + 12,90"
                    className="w-full rounded-xl border border-amber-300/80 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-amber-700/60 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {isPayment && (
                  <div>
                    <label className="mb-1 block text-xs text-slate-600 dark:text-slate-300">
                      Situação
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handlePaymentToggle(false)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          !form.is_paid
                            ? 'border-amber-500 bg-amber-500 text-slate-950'
                            : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Pendente
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePaymentToggle(true)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          form.is_paid
                            ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                            : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Pago
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {parseCurrencyInput(form.amount) > 0 && (
                <div className="space-y-2.5 border-t border-amber-300/40 pt-3 dark:border-amber-700/30">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={form.generate_transaction}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, generate_transaction: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-amber-400 text-indigo-500"
                    />
                    Gerar / atualizar lançamento no Financeiro
                  </label>

                  {form.generate_transaction && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <select
                        value={form.transaction_type}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, transaction_type: e.target.value }))
                        }
                        className="rounded-xl border border-amber-300/80 bg-white px-3 py-2 text-xs outline-none dark:border-amber-700/60 dark:bg-slate-950"
                      >
                        <option value="expense">Despesa</option>
                        <option value="income">Receita</option>
                      </select>

                      <select
                        value={form.finance_source}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, finance_source: e.target.value }))
                        }
                        className="rounded-xl border border-amber-300/80 bg-white px-3 py-2 text-xs outline-none dark:border-amber-700/60 dark:bg-slate-950"
                      >
                        <option value="">Sem conta/cartão</option>
                        {accounts.map((a) => (
                          <option key={`acc-${a.id}`} value={`acc:${a.id}`}>
                            Conta: {a.name}
                          </option>
                        ))}
                        {form.transaction_type === 'expense' &&
                          creditCards.map((c) => (
                            <option key={`card-${c.id}`} value={`card:${c.id}`}>
                              Cartão: {c.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {isPayment && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-300/40 pt-3 dark:border-amber-700/30">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={form.is_recurring}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          is_recurring: e.target.checked,
                          recurrence_day:
                            e.target.checked && !p.recurrence_day && p.due_date
                              ? String(Number(p.due_date.slice(8, 10)))
                              : p.recurrence_day,
                        }))
                      }
                      className="h-4 w-4 rounded border-amber-400 text-amber-500"
                    />
                    <Repeat className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Pagamento recorrente mensal
                  </label>

                  {form.is_recurring && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-300">
                        Todo dia:
                      </span>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={form.recurrence_day}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, recurrence_day: e.target.value }))
                        }
                        placeholder="10"
                        className="w-16 rounded-lg border border-amber-300/80 bg-white px-2.5 py-1 text-center text-xs outline-none dark:border-amber-700/60 dark:bg-slate-950"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Descrição / Observações
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Detalhes adicionais, links, endereço ou passos..."
                className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                {isEditing &&
                  (!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                      Excluir
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDelete}
                        className="rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                      >
                        {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-xl px-2.5 py-2 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        Cancelar
                      </button>
                    </div>
                  ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
                >
                  {saving ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Criar Registro'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Inline authenticated preview overlay */}
      {preview && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-100">
                  {preview.attachment.original_name}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatFileSize(preview.attachment.size_bytes)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                  aria-label="Fechar visualização"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-950 p-4">
              {preview.mimeType === 'application/pdf' ? (
                <iframe
                  src={preview.url}
                  title={preview.attachment.original_name}
                  className="h-[72vh] w-full rounded-lg border border-slate-800 bg-white"
                />
              ) : (
                <img
                  src={preview.url}
                  alt={preview.attachment.original_name}
                  className="max-h-[75vh] max-w-full rounded-lg object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
