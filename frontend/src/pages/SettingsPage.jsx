import { useCallback, useEffect, useState } from 'react';
import {
  Tags,
  SlidersHorizontal,
  Database,
  Users,
  Sun,
  Moon,
  Eye,
  EyeOff,
  FileJson,
  Download,
  UserPlus,
  Pencil,
  Trash2,
  ShieldCheck,
  User as UserIcon,
  AlertCircle,
  CheckCircle2,
  X,
  Check,
} from 'lucide-react';
import { api } from '../lib/api';
import { usePrivacy } from '../context/PrivacyContext';
import CategoriesPage from './CategoriesPage';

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
  activeTab = 'categories',
  onTabChange,
  onCategoriesChanged,
  onOpenBackup,
  darkMode,
  onToggleDarkMode,
}) {
  const isAdmin = currentUser?.role === 'admin';
  const { privacyMode, togglePrivacyMode } = usePrivacy();

  const tabs = [
    { id: 'categories', label: 'Categorias', icon: Tags },
    { id: 'preferences', label: 'Preferências', icon: SlidersHorizontal },
    { id: 'backup', label: 'Backup & Restauração', icon: Database },
    ...(isAdmin ? [{ id: 'users', label: 'Contas / Usuários', icon: Users }] : []),
  ];

  const effectiveTab =
    activeTab === 'users' && !isAdmin ? 'categories' : activeTab;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Ajustes</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Central de categorias, preferências, backups{isAdmin ? ' e gerenciamento de usuários' : ''}.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange?.(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/25'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {effectiveTab === 'categories' && (
        <CategoriesPage categories={categories} onChanged={onCategoriesChanged} />
      )}

      {effectiveTab === 'preferences' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                {darkMode ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
              </span>
              <div>
                <h2 className="text-sm font-semibold">Aparência</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Alterne entre Modo Escuro e Modo Claro. Preferência salva neste navegador.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {darkMode ? 'Usar Claro' : 'Usar Escuro'}
            </button>
          </section>

          <section className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  privacyMode
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {privacyMode ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </span>
              <div>
                <h2 className="text-sm font-semibold">Modo Privacidade</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Oculta valores monetários como <code>R$ ••••</code> em todas as telas e gráficos.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={togglePrivacyMode}
              className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                privacyMode
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {privacyMode ? 'Ativo' : 'Ativar'}
            </button>
          </section>
        </div>
      )}

      {effectiveTab === 'backup' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Database className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Backup &amp; Restauração</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Exporte seus dados em JSON (v6), baixe o banco SQLite completo ou restaure um
                backup{isAdmin ? '. Como admin, você também gerencia snapshots automáticos.' : '.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={api.getBackupExportUrl()}
              download
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              <FileJson className="h-4 w-4" />
              Baixar Backup (.json)
            </a>
            <a
              href={api.getBackupSqliteUrl()}
              download
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Baixar SQLite (.sqlite)
            </a>
            <button
              type="button"
              onClick={onOpenBackup}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/50 bg-indigo-500/10 px-4 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:text-indigo-300"
            >
              <Database className="h-4 w-4" />
              {isAdmin ? 'Abrir Central / Snapshots' : 'Restaurar de arquivo JSON'}
            </button>
          </div>
        </section>
      )}

      {effectiveTab === 'users' && isAdmin && (
        <UsersManagementSection currentUser={currentUser} />
      )}
    </div>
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
      {/* Form Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-1">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <UserPlus className="h-4 w-4 text-indigo-500" />
            {editingId ? 'Editar Usuário' : 'Cadastrar Usuário'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Cancelar edição"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="user-name"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Nome *
            </label>
            <input
              id="user-name"
              name="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome completo"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="user-email"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              E-mail *
            </label>
            <input
              id="user-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@exemplo.com"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="user-password"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {editingId ? 'Nova senha (opcional)' : 'Senha *'}
            </label>
            <input
              id="user-password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingId ? 'Deixe vazio para manter a atual' : 'Mínimo 6 caracteres'}
              autoComplete="new-password"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor="user-role"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Perfil
            </label>
            <select
              id="user-role"
              name="role"
              value={role}
              disabled={isEditingSelf}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="user">Usuário</option>
              <option value="admin">Administrador</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {editingId ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Cadastrar Usuário'}
          </button>
        </form>
      </section>

      {/* Users List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Users className="h-4 w-4 text-slate-400" />
            Usuários cadastrados ({users.length})
          </h2>
        </div>

        {loading ? (
          <p className="p-8 text-center text-sm text-slate-500">Carregando usuários...</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {users.map((u) => {
              const isSelf = u.id === currentUser?.id;
              const isAdmin = u.role === 'admin';
              return (
                <div
                  key={u.id}
                  className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    editingId === u.id ? 'bg-indigo-50/60 dark:bg-indigo-950/20' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isAdmin
                          ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {isAdmin ? (
                        <ShieldCheck className="h-5 w-5" />
                      ) : (
                        <UserIcon className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{u.name}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            isAdmin
                              ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {isAdmin ? 'Admin' : 'Usuário'}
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
                    <button
                      type="button"
                      onClick={() => startEdit(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      title="Editar usuário"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => handleDelete(u)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        title="Excluir usuário"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
