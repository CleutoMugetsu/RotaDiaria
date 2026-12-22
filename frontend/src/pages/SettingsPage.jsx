import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Moon,
  Pencil,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import CategoriesPage from './CategoriesPage';
import {
  ApiTokensForm,
  ClearTransactionsDangerCard,
  GoogleOAuthSection,
  IntegrationsConfigForms,
  PasskeysForm,
  UpdateNameForm,
  UpdatePasswordForm,
} from '../components/settings/SettingsSections';
import {
  Button,
  Card,
  Separator,
  TabsList,
  TabsTrigger,
} from '../components/ui/Primitives';

function formatDateTime(value) {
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

export default function SettingsPage({
  currentUser,
  categories,
  activeTab = 'preferences',
  onTabChange,
  onCategoriesChanged,
  onOpenBackup,
  darkMode,
  onToggleDarkMode,
}) {
  const { refreshUser } = useAuth();
  const { privacyMode, togglePrivacyMode } = usePrivacy();
  const isAdmin = currentUser?.role === 'admin';
  const [colsResetDone, setColsResetDone] = useState(false);

  const tabs = [
    { id: 'preferences', label: 'Preferências' },
    { id: 'profile', label: 'Perfil' },
    { id: 'categories', label: 'Categorias' },
    { id: 'security', label: 'Segurança' },
    { id: 'tokens', label: 'Tokens de API' },
    ...(isAdmin ? [{ id: 'integrations', label: 'Integrações' }] : []),
    { id: 'backup', label: 'Backup & Restauração' },
    ...(isAdmin ? [{ id: 'users', label: 'Contas / Usuários' }] : []),
  ];

  const allowedIds = new Set(tabs.map((t) => t.id));
  const effectiveTab = allowedIds.has(activeTab) ? activeTab : 'preferences';

  function handleResetCashflowCols() {
    try {
      localStorage.removeItem('rotina-cashflow-cols');
    } catch {
      // ignore
    }
    setColsResetDone(true);
    setTimeout(() => setColsResetDone(false), 2500);
  }

  return (
    <section className="space-y-6">
      {/* 1:1 settings/layout.tsx PageDescription */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <Settings className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ajustes</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Gerencie informações da conta, segurança e outras opções para otimizar sua experiência.
          </p>
        </div>
      </div>

      {/* 1:1 settings/page.tsx TabsList (horizontal scroll on mobile) */}
      <div className="w-full">
        <div className="overflow-x-auto overflow-y-hidden pb-1">
          <TabsList className="inline-flex w-max flex-nowrap md:w-auto">
            {tabs.map((tab) => (
              <TabsTrigger
                key={tab.id}
                active={effectiveTab === tab.id}
                onClick={() => onTabChange?.(tab.id)}
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* Preferências & Aparência */}
        {effectiveTab === 'preferences' && (
          <Card className="mt-4 p-6">
            <div className="space-y-4">
              <div>
                <h2 className="mb-1 text-xl font-semibold">Preferências</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Personalize sua experiência no Rotina ajustando aparência e visualização dos dados.
                </p>
              </div>
              <Separator />

              <div className="max-w-xl space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Tema da interface</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Alterne entre Modo Escuro e Modo Claro. Preferência salva neste navegador.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={onToggleDarkMode}>
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                    {darkMode ? 'Usar Claro' : 'Usar Escuro'}
                  </Button>
                </div>

                <Separator />

                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Modo Privacidade</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Oculta valores monetários como <code>R$ ••••</code> em todas as telas e gráficos.
                    </p>
                  </div>
                  <Button
                    variant={privacyMode ? 'default' : 'outline'}
                    size="sm"
                    onClick={togglePrivacyMode}
                  >
                    {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    {privacyMode ? 'Ativo' : 'Ativar'}
                  </Button>
                </div>

                <Separator />

                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">Colunas da tabela de Lançamentos</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Restaura todas as colunas visíveis padrão no Fluxo de Caixa.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleResetCashflowCols}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    {colsResetDone ? 'Restaurado!' : 'Restaurar padrão'}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        {/* Perfil (Nome & Senha) */}
        {effectiveTab === 'profile' && (
          <div className="mt-4 space-y-6">
            <Card className="p-6">
              <div className="space-y-4">
                <div>
                  <h2 className="mb-1 text-xl font-semibold">Alterar nome</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Atualize como seu nome aparece no Rotina. Esse nome é exibido na saudação e no menu do usuário.
                  </p>
                </div>
                <Separator />
                <UpdateNameForm currentName={currentUser?.name || ''} onUpdated={refreshUser} />
              </div>
            </Card>

            <Card className="p-6">
              <div className="space-y-4">
                <div>
                  <h2 className="mb-1 text-xl font-semibold">Alterar senha</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Defina uma nova senha forte para sua conta. Guarde-a em local seguro.
                  </p>
                </div>
                <Separator />
                <UpdatePasswordForm />
              </div>
            </Card>
          </div>
        )}

        {/* Categorias */}
        {effectiveTab === 'categories' && (
          <Card className="mt-4 p-6">
            <CategoriesPage categories={categories} onChanged={onCategoriesChanged} />
          </Card>
        )}

        {/* Segurança (Passkeys & Google OAuth) */}
        {effectiveTab === 'security' && (
          <div className="mt-4 space-y-6">
            <Card className="p-6">
              <div className="space-y-4">
                <div>
                  <h2 className="mb-1 text-xl font-semibold">Passkeys</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Passkeys permitem login sem senha, usando biometria (Face ID, Touch ID, Windows Hello) ou chaves de segurança.
                  </p>
                </div>
                <Separator />
                <PasskeysForm />
              </div>
            </Card>

            <Card className="p-6">
              <div className="space-y-4">
                <div>
                  <h2 className="mb-1 text-xl font-semibold">Contas vinculadas</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Gerencie provedores OAuth externos associados ao seu usuário.
                  </p>
                </div>
                <Separator />
                <GoogleOAuthSection user={currentUser} onUpdated={refreshUser} />
              </div>
            </Card>
          </div>
        )}

        {/* Tokens de API */}
        {effectiveTab === 'tokens' && (
          <Card className="mt-4 p-6">
            <div className="space-y-4">
              <div>
                <h2 className="mb-1 text-xl font-semibold">Tokens de API</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Crie e revogue chaves de acesso pessoais para integrar scripts e automações ao Rotina.
                </p>
              </div>
              <Separator />
              <ApiTokensForm />
            </div>
          </Card>
        )}

        {/* Integrações (Admin: Telegram & Gemini) */}
        {effectiveTab === 'integrations' && isAdmin && (
          <Card className="mt-4 p-6">
            <div className="space-y-4">
              <div>
                <h2 className="mb-1 text-xl font-semibold">Integrações</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Configure credenciais sensíveis salvas localmente em <code>./data/config.json</code>.
                </p>
              </div>
              <Separator />
              <IntegrationsConfigForms />
            </div>
          </Card>
        )}

        {/* Backup & Restauração */}
        {effectiveTab === 'backup' && (
          <div className="mt-4 space-y-6">
            <Card className="p-6">
              <div className="space-y-4">
                <div>
                  <h2 className="mb-1 text-xl font-semibold">Backup &amp; Restauração</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Exporte seus dados em JSON (v6), baixe o banco SQLite completo ou restaure um
                    backup{isAdmin ? '. Como admin, você também gerencia snapshots automáticos.' : '.'}
                  </p>
                </div>
                <Separator />
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={api.getBackupExportUrl()}
                    download
                    className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition hover:bg-indigo-500"
                  >
                    <FileJson className="h-4 w-4" />
                    Baixar Backup (.json)
                  </a>
                  <a
                    href={api.getBackupSqliteUrl()}
                    download
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    Baixar SQLite (.sqlite)
                  </a>
                  <Button variant="outline" onClick={onOpenBackup}>
                    <Database className="h-4 w-4" />
                    {isAdmin ? 'Abrir Central / Snapshots' : 'Restaurar de arquivo JSON'}
                  </Button>
                </div>
              </div>
            </Card>

            <ClearTransactionsDangerCard onCleared={onCategoriesChanged} />
          </div>
        )}

        {/* Contas / Usuários (Admin) */}
        {effectiveTab === 'users' && isAdmin && (
          <Card className="mt-4 p-6">
            <div className="space-y-4">
              <div>
                <h2 className="mb-1 text-xl font-semibold">Contas / Usuários</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Cadastre, edite e gerencie todos os usuários com acesso ao servidor Rotina.
                </p>
              </div>
              <Separator />
              <UsersManagementSection currentUser={currentUser} />
            </div>
          </Card>
        )}
      </div>
    </section>
  );
}

function UsersManagementSection({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      setError('');
      const list = await api.getUsers();
      setUsers(list || []);
    } catch (err) {
      setError(err.message || 'Não foi possível carregar os usuários.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function resetForm() {
    setEditingId(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('user');
  }

  function startEdit(u) {
    setEditingId(u.id);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role || 'user');
    setError('');
    setSuccess('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (name.trim().length < 2) {
      setError('Informe um nome válido (mínimo 2 caracteres).');
      return;
    }
    if (!email.trim()) {
      setError('Informe um e-mail válido.');
      return;
    }
    if (!editingId && password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (editingId && password.length > 0 && password.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name: name.trim(),
        email: email.trim(),
        role,
        ...(password.length > 0 ? { password } : {}),
      };

      if (editingId) {
        await api.updateUser(editingId, payload);
        setSuccess('Usuário atualizado com sucesso.');
      } else {
        await api.createUser({ ...payload, password });
        setSuccess('Usuário cadastrado com sucesso (8 categorias iniciais criadas).');
      }

      resetForm();
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Erro ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(u) {
    setError('');
    setSuccess('');
    if (
      !window.confirm(
        `Excluir o usuário "${u.name}" (${u.email})? Todos os dados desse usuário serão removidos.`
      )
    ) {
      return;
    }
    try {
      await api.deleteUser(u.id);
      if (editingId === u.id) resetForm();
      setSuccess('Usuário excluído com sucesso.');
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Erro ao excluir usuário.');
    }
  }

  const isEditingSelf = editingId === currentUser?.id;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {/* Form */}
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60 xl:col-span-1">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="h-4 w-4 text-indigo-500" />
            {editingId ? 'Editar Usuário' : 'Cadastrar Usuário'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
              title="Cancelar edição"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label htmlFor="user-name" className="mb-1 block text-xs font-medium text-slate-500">
              Nome *
            </label>
            <input
              id="user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome completo"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="user-email" className="mb-1 block text-xs font-medium text-slate-500">
              E-mail *
            </label>
            <input
              id="user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@exemplo.com"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="user-password" className="mb-1 block text-xs font-medium text-slate-500">
              {editingId ? 'Nova senha (opcional)' : 'Senha *'}
            </label>
            <input
              id="user-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingId ? 'Deixe vazio para manter' : 'Mínimo 6 caracteres'}
              autoComplete="new-password"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <label htmlFor="user-role" className="mb-1 block text-xs font-medium text-slate-500">
              Perfil
            </label>
            <select
              id="user-role"
              value={role}
              disabled={isEditingSelf}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="user">Usuário</option>
              <option value="admin">Administrador</option>
            </select>
          </div>

          <Button type="submit" disabled={saving} className="w-full">
            {editingId ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Cadastrar Usuário'}
          </Button>
        </form>
      </section>

      {/* List */}
      <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 xl:col-span-2">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-slate-400" />
            Usuários cadastrados ({users.length})
          </h3>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Carregando usuários...</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {users.map((u) => {
              const isSelf = u.id === currentUser?.id;
              const isAdminRow = u.role === 'admin';
              return (
                <div
                  key={u.id}
                  className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    editingId === u.id ? 'bg-indigo-50/60 dark:bg-indigo-950/20' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isAdminRow
                          ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {isAdminRow ? (
                        <ShieldCheck className="h-4 w-4" />
                      ) : (
                        <UserIcon className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{u.name}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            isAdminRow
                              ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {isAdminRow ? 'Admin' : 'Usuário'}
                        </span>
                        {isSelf && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Você
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {u.email} • Criado em {formatDateTime(u.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => startEdit(u)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </Button>
                    {!isSelf && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                        onClick={() => handleDelete(u)}
                        title="Excluir usuário"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
