import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { startRegistration } from '@simplewebauthn/browser';
import { api, getAuthToken } from '../../lib/api';
import {
  Badge,
  Button,
  ConfirmDialog,
  DialogShell,
  Input,
  Label,
} from '../ui/Primitives';

function formatShortDate(value) {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

/* ==================== 1:1 update-name-form.tsx ==================== */
export function UpdateNameForm({ currentName = '', onUpdated }) {
  const parts = String(currentName || '').trim().split(/\s+/);
  const [firstName, setFirstName] = useState(parts[0] || '');
  const [lastName, setLastName] = useState(parts.slice(1).join(' ') || '');
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const p = String(currentName || '').trim().split(/\s+/);
    setFirstName(p[0] || '');
    setLastName(p.slice(1).join(' ') || '');
  }, [currentName]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      setIsPending(true);
      const res = await api.updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
      setMessage(res?.message || 'Nome atualizado com sucesso.');
      await onUpdated?.();
    } catch (err) {
      setError(err.message || 'Erro ao atualizar nome.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col space-y-6">
      <div className="max-w-md space-y-4">
        <div className="space-y-2">
          <Label htmlFor="firstName">Primeiro nome</Label>
          <Input
            id="firstName"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            disabled={isPending}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="lastName">Sobrenome</Label>
          <Input
            id="lastName"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            disabled={isPending}
          />
        </div>

        {error && <p className="text-xs text-red-500">{error}</p>}
        {message && <p className="text-xs text-emerald-600 dark:text-emerald-400">{message}</p>}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending} className="w-fit">
          {isPending ? 'Atualizando...' : 'Atualizar nome'}
        </Button>
      </div>
    </form>
  );
}

/* ==================== 1:1 update-password-form.tsx ==================== */
function validatePassword(password) {
  const hasLowercase = /[a-z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  const hasMinLength = password.length >= 7;
  const hasMaxLength = password.length <= 23;
  return {
    hasLowercase,
    hasUppercase,
    hasNumber,
    hasSpecial,
    hasMinLength,
    hasMaxLength,
    isValid: hasLowercase && hasUppercase && hasNumber && hasSpecial && hasMinLength && hasMaxLength,
  };
}

function PasswordRequirement({ met, label }) {
  return (
    <div
      className={`flex items-center gap-1.5 text-xs transition-colors ${
        met ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
      }`}
    >
      {met ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
      <span>{label}</span>
    </div>
  );
}

export function UpdatePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const passwordsMatch = !confirmPassword ? null : newPassword === confirmPassword;
  const validation = validatePassword(newPassword);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    if (!validation.isValid) {
      setError('A senha não atende aos requisitos de segurança.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('As senhas não coincidem.');
      return;
    }
    try {
      setIsPending(true);
      const res = await api.updatePassword({ currentPassword, newPassword, confirmPassword });
      setMessage(res?.message || 'Senha atualizada com sucesso.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message || 'Erro ao atualizar senha.');
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col space-y-6">
      <div className="max-w-md space-y-4">
        <div className="space-y-2">
          <Label htmlFor="currentPassword">
            Senha atual <span className="text-red-500">*</span>
          </Label>
          <div className="relative">
            <Input
              id="currentPassword"
              type={showCurrent ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={isPending}
              placeholder="Digite sua senha atual"
              required
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              tabIndex={-1}
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Por segurança, confirme sua senha atual antes de alterá-la.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="newPassword">
            Nova senha <span className="text-red-500">*</span>
          </Label>
          <div className="relative">
            <Input
              id="newPassword"
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={isPending}
              placeholder="Crie uma senha forte"
              required
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              tabIndex={-1}
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {newPassword.length > 0 && (
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
              <PasswordRequirement met={validation.hasMinLength} label="Mínimo 7 caracteres" />
              <PasswordRequirement met={validation.hasMaxLength} label="Máximo 23 caracteres" />
              <PasswordRequirement met={validation.hasLowercase} label="Letra minúscula" />
              <PasswordRequirement met={validation.hasUppercase} label="Letra maiúscula" />
              <PasswordRequirement met={validation.hasNumber} label="Número" />
              <PasswordRequirement met={validation.hasSpecial} label="Caractere especial" />
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">
            Confirmar nova senha <span className="text-red-500">*</span>
          </Label>
          <div className="relative">
            <Input
              id="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isPending}
              placeholder="Repita a senha"
              required
              className={`pr-16 ${
                passwordsMatch === false
                  ? 'border-red-500'
                  : passwordsMatch === true
                  ? 'border-emerald-500'
                  : ''
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-9 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              tabIndex={-1}
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            {passwordsMatch !== null && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {passwordsMatch ? (
                  <Check className="h-4 w-4 text-emerald-500" />
                ) : (
                  <X className="h-4 w-4 text-red-500" />
                )}
              </div>
            )}
          </div>
          {passwordsMatch === false && (
            <p className="flex items-center gap-1 text-xs text-red-500">
              <X className="h-3.5 w-3.5" />
              As senhas não coincidem
            </p>
          )}
          {passwordsMatch === true && (
            <p className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              As senhas coincidem
            </p>
          )}
        </div>

        {error && <p className="text-xs text-red-500">{error}</p>}
        {message && <p className="text-xs text-emerald-600 dark:text-emerald-400">{message}</p>}
      </div>

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={
            isPending ||
            passwordsMatch === false ||
            (newPassword.length > 0 && !validation.isValid)
          }
          className="w-fit"
        >
          {isPending ? 'Atualizando...' : 'Atualizar senha'}
        </Button>
      </div>
    </form>
  );
}

/* ==================== 1:1 passkeys-form.tsx ==================== */
export function PasskeysForm() {
  const [passkeys, setPasskeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [deleteId, setDeleteId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const passkeySupported =
    typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';

  const fetchPasskeys = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError('');
    try {
      const list = await api.getPasskeys();
      setPasskeys(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar passkeys.');
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPasskeys(true);
  }, [fetchPasskeys]);

  async function handleAdd() {
    if (!passkeySupported) {
      setError('Passkeys não são suportadas neste navegador/dispositivo.');
      return;
    }
    try {
      setAdding(true);
      setError('');
      const options = await api.getPasskeyRegisterOptions();
      const attResp = await startRegistration({ optionsJSON: options });
      await api.verifyPasskeyRegister({
        name: addName.trim() || 'Passkey',
        response: attResp,
      });
      setAddName('');
      setAddOpen(false);
      await fetchPasskeys(false);
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        setError(err?.message || 'Erro ao registrar passkey.');
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleRename(id) {
    if (!editName.trim()) return;
    try {
      setRenaming(true);
      setError('');
      await api.renamePasskey(id, editName.trim());
      setEditingId(null);
      setEditName('');
      await fetchPasskeys(false);
    } catch (err) {
      setError(err?.message || 'Erro ao renomear passkey.');
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    if (!deleteId) return;
    try {
      setDeleting(true);
      setError('');
      await api.deletePasskey(deleteId);
      setDeleteId(null);
      await fetchPasskeys(false);
    } catch (err) {
      setError(err?.message || 'Erro ao remover passkey.');
    } finally {
      setDeleting(false);
    }
  }

  const deviceTypeLabel = (type) => {
    if (type === 'singleDevice') return 'Dispositivo único';
    if (type === 'multiDevice') return 'Multi-dispositivo';
    return type || 'Passkey';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Suas passkeys</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Gerencie suas passkeys para login sem senha.
          </p>
        </div>
        <Button
          size="sm"
          disabled={!passkeySupported}
          onClick={() => {
            setAddName('');
            setError('');
            setAddOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Nova Passkey
        </Button>
      </div>

      {error && !addOpen && (
        <div className="flex items-center gap-2 text-xs text-red-500">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!passkeySupported && !loading && (
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Este navegador/dispositivo não suporta passkeys (requer HTTPS ou localhost).
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : passkeys.length === 0 ? (
        <div className="flex items-center gap-3 py-4 text-slate-500 dark:text-slate-400">
          <Fingerprint className="h-5 w-5" />
          <p className="text-sm">
            Nenhuma passkey cadastrada. Adicione uma para login sem senha.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {passkeys.map((pk) => (
            <div key={pk.id} className="flex items-center justify-between gap-2 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800">
                  <Fingerprint className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  {editingId === pk.id ? (
                    <div className="flex items-center gap-2">
                      <Input
                        className="h-7 w-40 text-xs"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRename(pk.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        disabled={renaming}
                      />
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => handleRename(pk.id)}>
                        {renaming ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Salvar'}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditingId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium">{pk.name || 'Passkey sem nome'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(pk.id);
                            setEditName(pk.name || '');
                          }}
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {deviceTypeLabel(pk.device_type)} · Criada em {formatShortDate(pk.created_at)}
                      </p>
                    </>
                  )}
                </div>
              </div>
              {editingId !== pk.id && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                  onClick={() => setDeleteId(pk.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <DialogShell
        open={addOpen}
        onClose={adding ? undefined : () => setAddOpen(false)}
        title="Registrar Passkey"
        description="Dê um nome para identificar esta passkey. Em seguida, seu navegador solicitará a confirmação biométrica."
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="passkeyName">Nome (opcional)</Label>
            <Input
              id="passkeyName"
              placeholder="Ex: Windows Hello, iPhone..."
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              disabled={adding}
            />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddOpen(false)} disabled={adding}>
              Cancelar
            </Button>
            <Button onClick={handleAdd} disabled={adding}>
              {adding ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Registrando...
                </>
              ) : (
                'Registrar'
              )}
            </Button>
          </div>
        </div>
      </DialogShell>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        title="Remover passkey?"
        description="Esta passkey não poderá mais ser usada para login. Esta ação não pode ser desfeita."
        confirmLabel="Remover"
        pendingLabel="Removendo..."
        busy={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}

/* ==================== Google OAuth Link Section ==================== */
export function GoogleOAuthSection({ user, onUpdated }) {
  const [providers, setProviders] = useState({ googleEnabled: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.getAuthProviders().then((res) => res && setProviders(res)).catch(() => {});
  }, []);

  const linked = Boolean(user?.has_google_linked);

  function handleLink() {
    if (!providers.googleEnabled) {
      setError('Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no arquivo .env para habilitar o login com Google.');
      return;
    }
    const token = getAuthToken();
    window.location.href = `/api/auth/google?link_token=${encodeURIComponent(token)}`;
  }

  async function handleUnlink() {
    try {
      setBusy(true);
      setError('');
      setMessage('');
      await api.unlinkGoogle();
      setMessage('Conta Google desvinculada.');
      await onUpdated?.();
    } catch (err) {
      setError(err.message || 'Erro ao desvincular conta Google.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">Login com Google OAuth</h3>
            <Badge variant={linked ? 'success' : 'secondary'}>
              {linked ? 'Vinculada' : 'Não vinculada'}
            </Badge>
            {!providers.googleEnabled && (
              <Badge variant="warning">Não configurado no .env</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Vincule sua conta Google para entrar rapidamente sem digitar senha.
          </p>
        </div>

        {linked ? (
          <Button variant="outline" size="sm" onClick={handleUnlink} disabled={busy}>
            {busy ? 'Desvinculando...' : 'Desvincular'}
          </Button>
        ) : (
          <Button
            variant={providers.googleEnabled ? 'default' : 'outline'}
            size="sm"
            onClick={handleLink}
          >
            Vincular Google
          </Button>
        )}
      </div>

      {error && <p className="text-xs text-amber-600 dark:text-amber-300">{error}</p>}
      {message && <p className="text-xs text-emerald-600 dark:text-emerald-400">{message}</p>}
    </div>
  );
}

/* ==================== 1:1 api-tokens-form.tsx (standalone) ==================== */
export function ApiTokensForm() {
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [newToken, setNewToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [revokeId, setRevokeId] = useState(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [error, setError] = useState('');

  const loadTokens = useCallback(async () => {
    try {
      setLoading(true);
      const list = await api.getApiTokens();
      setTokens(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message || 'Erro ao carregar tokens.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  async function handleCreate() {
    if (!tokenName.trim()) return;
    try {
      setIsCreating(true);
      setError('');
      const res = await api.createApiToken(tokenName.trim());
      if (res?.token) {
        setNewToken(res.token);
        setTokenName('');
        await loadTokens();
      }
    } catch (err) {
      setError(err.message || 'Erro ao criar token.');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCopy() {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = newToken;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleRevoke() {
    if (!revokeId) return;
    try {
      setIsRevoking(true);
      await api.revokeApiToken(revokeId);
      setRevokeId(null);
      await loadTokens();
    } catch (err) {
      setError(err.message || 'Erro ao revogar token.');
    } finally {
      setIsRevoking(false);
    }
  }

  function closeCreate() {
    setIsCreateOpen(false);
    setNewToken('');
    setTokenName('');
    setError('');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Tokens pessoais ativos</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Use no cabeçalho <code className="text-xs">Authorization: Bearer rot_...</code> para
            acessar a API REST do Rotina.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Novo Token
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : tokens.length === 0 ? (
        <div className="flex items-center gap-3 py-4 text-slate-500 dark:text-slate-400">
          <KeyRound className="h-5 w-5" />
          <p className="text-sm">Nenhum token ativo. Crie um token para integrações externas.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {tokens.map((token) => (
            <div key={token.id} className="flex items-center justify-between gap-2 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{token.name}</span>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {token.token_prefix}...
                    </Badge>
                  </div>
                  <p className="py-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {token.last_used_at
                      ? `Último uso em ${formatShortDate(token.last_used_at)}`
                      : 'Nunca usado'}
                    {' · '}
                    Criado em {formatShortDate(token.created_at)}
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                onClick={() => setRevokeId(token.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <DialogShell
        open={isCreateOpen}
        onClose={closeCreate}
        title={newToken ? 'Token Criado' : 'Criar Token de API'}
        description={
          newToken
            ? 'Copie o token abaixo. Ele não será exibido novamente.'
            : 'Crie um token pessoal para scripts ou automações integradas ao Rotina.'
        }
        maxWidthClass="sm:max-w-md"
      >
        {!newToken ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tokenName">Nome do token</Label>
              <Input
                id="tokenName"
                placeholder="Ex: Automação Casa, Script Backup..."
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreate();
                }}
              />
            </div>
            {error && <p className="text-xs text-red-500">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={closeCreate}>
                Cancelar
              </Button>
              <Button onClick={handleCreate} disabled={isCreating || !tokenName.trim()}>
                {isCreating ? 'Criando...' : 'Criar Token'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Seu token de API</Label>
              <div className="relative">
                <Input value={newToken} readOnly className="pr-10 font-mono text-xs" />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
            <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              <p className="font-semibold">Importante:</p>
              <ul className="mt-1 list-inside list-disc space-y-1">
                <li>Guarde este token em local seguro</li>
                <li>Ele não será exibido novamente</li>
                <li>Revogue-o imediatamente se houver vazamento</li>
              </ul>
            </div>
            <div className="flex justify-end">
              <Button onClick={closeCreate}>Fechar</Button>
            </div>
          </div>
        )}
      </DialogShell>

      <ConfirmDialog
        open={Boolean(revokeId)}
        onClose={() => setRevokeId(null)}
        title="Revogar token?"
        description="Qualquer integração usando este token perderá o acesso imediatamente. Esta ação não pode ser desfeita."
        confirmLabel="Revogar"
        pendingLabel="Revogando..."
        busy={isRevoking}
        onConfirm={handleRevoke}
      />
    </div>
  );
}

/* ==================== 1:1 telegram-config-form.tsx & gemini-config-form.tsx ==================== */
export function IntegrationsConfigForms() {
  const [botToken, setBotToken] = useState('');
  const [allowedChatId, setAllowedChatId] = useState('');
  const [telegramUserId, setTelegramUserId] = useState('');
  const [availableUsers, setAvailableUsers] = useState([]);
  const [telegramRunning, setTelegramRunning] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [searxngUrl, setSearxngUrl] = useState('');
  const [priceSearchDomains, setPriceSearchDomains] = useState(
    'mercadolivre.com.br, amazon.com.br, olx.com.br'
  );
  const [showToken, setShowToken] = useState(false);
  const [showChatId, setShowChatId] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [savingGemini, setSavingGemini] = useState(false);
  const [savingSearxng, setSavingSearxng] = useState(false);
  const [tgMsg, setTgMsg] = useState('');
  const [gmMsg, setGmMsg] = useState('');
  const [sxMsg, setSxMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getIntegrationsConfig()
      .then((res) => {
        if (!res) return;
        setBotToken(res.telegramBotToken || '');
        setAllowedChatId(res.telegramAllowedChatId || '');
        setTelegramUserId(res.telegramUserId ? String(res.telegramUserId) : '');
        setAvailableUsers(Array.isArray(res.users) ? res.users : []);
        setTelegramRunning(Boolean(res.telegramBotRunning));
        setGeminiKey(res.geminiApiKey || '');
        setGeminiModel(res.geminiModel || 'gemini-2.5-flash');
        setSearxngUrl(res.searxngUrl || '');
        if (Array.isArray(res.priceSearchDomains)) {
          setPriceSearchDomains(res.priceSearchDomains.join(', '));
        }
      })
      .catch((err) => setError(err.message || 'Erro ao carregar integrações.'))
      .finally(() => setLoading(false));
  }, []);

  async function saveTelegram() {
    try {
      setSavingTelegram(true);
      setTgMsg('');
      setError('');
      const res = await api.updateIntegrationsConfig({
        telegramBotToken: botToken,
        telegramAllowedChatId: allowedChatId,
        telegramUserId: telegramUserId ? Number(telegramUserId) : null,
      });
      setBotToken(res.telegramBotToken || '');
      setAllowedChatId(res.telegramAllowedChatId || '');
      setTelegramUserId(res.telegramUserId ? String(res.telegramUserId) : '');
      setTelegramRunning(Boolean(res.telegramBotRunning));
      setTgMsg(
        res.telegramBotRunning
          ? 'Credenciais salvas e bot do Telegram recarregado (ativo).'
          : 'Credenciais salvas em ./data/config.json (bot inativo sem token).'
      );
    } catch (err) {
      setError(err.message || 'Erro ao salvar credenciais do Telegram.');
    } finally {
      setSavingTelegram(false);
    }
  }

  async function saveGemini() {
    try {
      setSavingGemini(true);
      setGmMsg('');
      setError('');
      const res = await api.updateIntegrationsConfig({
        geminiApiKey: geminiKey,
        geminiModel: geminiModel.trim() || 'gemini-2.5-flash',
      });
      setGeminiKey(res.geminiApiKey || '');
      setGeminiModel(res.geminiModel || 'gemini-2.5-flash');
      setGmMsg('Configuração do Google Gemini salva em ./data/config.json.');
    } catch (err) {
      setError(err.message || 'Erro ao salvar token do Gemini.');
    } finally {
      setSavingGemini(false);
    }
  }

  async function saveSearxng() {
    try {
      setSavingSearxng(true);
      setSxMsg('');
      setError('');
      const res = await api.updateIntegrationsConfig({
        searxngUrl: searxngUrl.trim(),
        priceSearchDomains,
      });
      setSearxngUrl(res.searxngUrl || '');
      if (Array.isArray(res.priceSearchDomains)) {
        setPriceSearchDomains(res.priceSearchDomains.join(', '));
      }
      setSxMsg(
        res.hasSearxngUrl
          ? 'Configurações de busca salvas em ./data/config.json.'
          : 'Configurações salvas — sem URL do SearXNG, o assistente usará DuckDuckGo + Wikipedia automaticamente.'
      );
    } catch (err) {
      setError(err.message || 'Erro ao salvar URL do SearXNG.');
    } finally {
      setSavingSearxng(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 1:1 telegram-config-form.tsx */}
      <div className="rounded-xl border-2 border-red-500/40 bg-red-500/[0.03] p-5">
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-500/15 text-red-500">
              <Send className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-red-600 dark:text-red-400">
                  Telegram Bot
                </h3>
                <Badge variant="destructive" className="py-0 text-[10px] font-semibold">
                  <AlertTriangle className="h-3 w-3" />
                  Sensível
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Credenciais salvas diretamente no arquivo local{' '}
                <code className="font-mono font-medium">./data/config.json</code>
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-500 dark:text-slate-400">
            Altere com atenção: essas credenciais controlam o acesso remoto para registrar
            lançamentos financeiros no seu Rotina via Telegram.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="telegram_bot_token" className="text-xs">
                Token do Bot do Telegram (<code className="text-xs">TELEGRAM_BOT_TOKEN</code>)
              </Label>
              <div className="relative">
                <Input
                  id="telegram_bot_token"
                  type={showToken ? 'text' : 'password'}
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder="ex: 7123456789:AAFnkXYZ..."
                  autoComplete="off"
                  className="border-red-500/30 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  tabIndex={-1}
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Token fornecido pelo <strong>@BotFather</strong> ao criar seu bot.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="telegram_allowed_chat_id" className="text-xs">
                IDs autorizados do Telegram (<code className="text-xs">ALLOWED_CHAT_ID</code>)
              </Label>
              <div className="relative">
                <Input
                  id="telegram_allowed_chat_id"
                  type={showChatId ? 'text' : 'password'}
                  value={allowedChatId}
                  onChange={(e) => setAllowedChatId(e.target.value)}
                  placeholder="ex: 123456789, 987654321"
                  autoComplete="off"
                  className="border-red-500/30 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowChatId((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  tabIndex={-1}
                >
                  {showChatId ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Separe múltiplos Chat IDs por vírgula.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="telegram_user_id" className="text-xs">
              Usuário do Rotina vinculado ao Bot
            </Label>
            <select
              id="telegram_user_id"
              value={telegramUserId}
              onChange={(e) => setTelegramUserId(e.target.value)}
              className="flex h-9 w-full rounded-lg border border-red-500/30 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="">Automático (primeiro usuário cadastrado)</option>
              {availableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Status atual do bot:{' '}
              <strong className={telegramRunning ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                {telegramRunning ? 'Ativo (long-polling)' : 'Inativo'}
              </strong>
            </p>
          </div>

          {tgMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{tgMsg}</p>}

          <div className="flex justify-end pt-1">
            <Button variant="destructive" onClick={saveTelegram} disabled={savingTelegram}>
              {savingTelegram ? 'Salvando credenciais...' : 'Salvar credenciais do Telegram'}
            </Button>
          </div>
        </div>
      </div>

      {/* 1:1 gemini-config-form.tsx */}
      <div className="rounded-xl border-2 border-red-500/40 bg-red-500/[0.03] p-5">
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-500/15 text-red-500">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-red-600 dark:text-red-400">
                  Google Gemini (IA)
                </h3>
                <Badge variant="destructive" className="py-0 text-[10px] font-semibold">
                  <AlertTriangle className="h-3 w-3" />
                  Sensível
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Credenciais salvas diretamente no arquivo local{' '}
                <code className="font-mono font-medium">./data/config.json</code>
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-500 dark:text-slate-400">
            Altere com atenção: essa chave de API é utilizada pelo assistente do Telegram e pelos
            relatórios de Insights financeiros com Inteligência Artificial.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="gemini_api_key" className="text-xs">
              Chave de API do Google Gemini (<code className="text-xs">GEMINI_API_KEY</code>)
            </Label>
            <div className="relative">
              <Input
                id="gemini_api_key"
                type={showGemini ? 'text' : 'password'}
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="ex: AIzaSy..."
                autoComplete="off"
                className="border-red-500/30 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowGemini((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                tabIndex={-1}
              >
                {showGemini ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Obtenha sua chave gratuitamente no{' '}
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-red-500 underline"
              >
                Google AI Studio
              </a>
              .
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gemini_model" className="text-xs">
              Modelo Gemini (<code className="text-xs">GEMINI_MODEL</code>)
            </Label>
            <Input
              id="gemini_model"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              placeholder="gemini-2.5-flash"
              autoComplete="off"
              className="max-w-xs border-red-500/30"
            />
          </div>

          {gmMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{gmMsg}</p>}

          <div className="flex justify-end pt-1">
            <Button variant="destructive" onClick={saveGemini} disabled={savingGemini}>
              {savingGemini ? 'Salvando token...' : 'Salvar token do Gemini'}
            </Button>
          </div>
        </div>
      </div>

      {/* SearXNG Self-Hosted Web Search */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold">SearXNG (Busca Web Self-Hosted)</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Motor principal de pesquisa na internet salvo em{' '}
                <code className="font-mono font-medium">./data/config.json</code>. Se estiver vazio
                ou offline, o assistente usa DuckDuckGo + Wikipedia automaticamente.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="searxng_url" className="text-xs">
              URL do SearXNG (Busca Web)
            </Label>
            <Input
              id="searxng_url"
              value={searxngUrl}
              onChange={(e) => setSearxngUrl(e.target.value)}
              placeholder="http://localhost:8888"
              autoComplete="off"
              className="max-w-md"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Aceita endereço local (ex.: <code>http://localhost:8888</code>) ou IP/Tailscale da sua
              instância SearXNG com <code>format=json</code> habilitado.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="price_search_domains" className="text-xs">
              Sites preferidos para pesquisa de preços
            </Label>
            <Input
              id="price_search_domains"
              value={priceSearchDomains}
              onChange={(e) => setPriceSearchDomains(e.target.value)}
              placeholder="mercadolivre.com.br, amazon.com.br, olx.com.br"
              autoComplete="off"
              className="max-w-lg"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Separe os domínios por vírgula. Deixe vazio para pesquisar livremente em toda a web.
              Quando houver menos de 2 resultados com preço nesses sites, o assistente complementa
              automaticamente com a busca aberta.
            </p>
          </div>

          {sxMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{sxMsg}</p>}

          <div className="flex justify-end pt-1">
            <Button onClick={saveSearxng} disabled={savingSearxng}>
              {savingSearxng ? 'Salvando...' : 'Salvar configurações de busca'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== Zona de Perigo: Limpar Transações ==================== */
export function ClearTransactionsDangerCard({ onCleared }) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  function openModal() {
    setConfirmation('');
    setPassword('');
    setShowPassword(false);
    setError('');
    setOpen(true);
  }

  function closeModal() {
    if (busy) return;
    setOpen(false);
    setConfirmation('');
    setPassword('');
    setShowPassword(false);
    setError('');
  }

  async function handleConfirm(e) {
    e.preventDefault();
    setError('');
    if (confirmation.trim() !== 'LIMPAR') {
      setError('Digite exatamente LIMPAR para confirmar.');
      return;
    }
    if (!password) {
      setError('Informe sua senha atual.');
      return;
    }

    try {
      setBusy(true);
      const res = await api.clearTransactions({
        confirmation: confirmation.trim(),
        password,
      });
      setOpen(false);
      setConfirmation('');
      setPassword('');
      setResultMsg(
        res?.message || `${res?.deleted_count ?? 0} transação(ões) removida(s) com sucesso.`
      );
      await onCleared?.();
    } catch (err) {
      setError(err.message || 'Não foi possível limpar as transações.');
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = confirmation.trim() === 'LIMPAR' && password.length > 0 && !busy;

  return (
    <div className="rounded-xl border-2 border-red-500/40 bg-red-500/[0.03] p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
            <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
              Zona de Perigo — Limpar Transações
            </h3>
          </div>
          <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Remove <strong>todas as transações</strong> (receitas, despesas, transferências,
            parcelamentos e faturas pagas) apenas da sua conta de forma irreversível. Suas contas
            bancárias, cartões de crédito, categorias, compras futuras, orçamentos e rotinas
            permanecerão intactos.
          </p>
          {resultMsg && (
            <p className="pt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {resultMsg}
            </p>
          )}
        </div>

        <Button
          variant="destructive"
          size="sm"
          className="shrink-0"
          onClick={openModal}
        >
          <Trash2 className="h-4 w-4" />
          Limpar todas as transações
        </Button>
      </div>

      <DialogShell
        open={open}
        onClose={closeModal}
        title="Confirmar limpeza de transações"
        description="Esta ação exige dupla confirmação e não pode ser desfeita."
        maxWidthClass="sm:max-w-md"
      >
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-700 dark:text-red-300">
            <strong className="font-semibold">Atenção:</strong> todas as suas transações e faturas
            pagas serão apagadas permanentemente. Contas, cartões, categorias, compras futuras,
            orçamentos e rotinas serão mantidos intactos.
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clear-tx-confirm">
              Digite <code className="font-semibold text-red-600 dark:text-red-400">LIMPAR</code>{' '}
              para confirmar
            </Label>
            <Input
              id="clear-tx-confirm"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="LIMPAR"
              autoComplete="off"
              disabled={busy}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clear-tx-password">Senha atual</Label>
            <div className="relative">
              <Input
                id="clear-tx-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite sua senha atual"
                autoComplete="current-password"
                className="pr-10"
                disabled={busy}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                tabIndex={-1}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={closeModal} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={!canSubmit}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Limpando...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  Apagar todas as transações
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogShell>
    </div>
  );
}
