import { useState } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  Ticket,
  Calendar,
  Wallet,
  Plus,
  Menu,
  X,
  Sun,
  Moon,
  Tags,
  Layers,
  Database,
  LogOut,
  Settings,
  Eye,
  EyeOff,
  Search,
  Bell,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'routines', label: 'Rotina Diária', icon: CheckSquare },
  { id: 'tickets', label: 'Chamados', icon: Ticket },
  { id: 'calendar', label: 'Calendário', icon: Calendar },
  { id: 'finance', label: 'Financeiro', icon: Wallet },
  { id: 'categories', label: 'Categorias', icon: Tags },
];

export default function Layout({
  activePage,
  onNavigate,
  onNewRecord,
  onOpenBackup,
  onOpenSearch,
  onOpenNotifications,
  notificationCounts,
  user,
  onLogout,
  darkMode,
  onToggleDarkMode,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { privacyMode, togglePrivacyMode } = usePrivacy();

  const isAdmin = user?.role === 'admin';
  const navItems = isAdmin
    ? [...NAV_ITEMS, { id: 'settings', label: 'Configurações', icon: Settings }]
    : NAV_ITEMS;
  const currentNav = navItems.find((i) => i.id === activePage) || navItems[0];
  const criticalCount = notificationCounts?.critical || 0;
  const totalAlertCount = notificationCounts?.total || 0;
  const badgeCount = criticalCount > 0 ? criticalCount : totalAlertCount;
  const badgeClass =
    criticalCount > 0
      ? 'bg-red-500 text-white'
      : 'bg-amber-500 text-slate-950';

  function handleNavClick(id) {
    onNavigate(id);
    setMobileOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-sm font-bold leading-tight tracking-tight">Rotina</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Produtividade &amp; Finanças
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2 p-4">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNewRecord();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Novo Registro
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenSearch?.();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500 transition hover:border-indigo-400 hover:text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:border-indigo-500/60 dark:hover:text-slate-200"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              Buscar...
            </span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenNotifications?.();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 transition hover:border-indigo-400 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-indigo-500/60 dark:hover:text-slate-100"
          >
            <span className="inline-flex items-center gap-2">
              <Bell className={`h-3.5 w-3.5 ${criticalCount > 0 ? 'text-red-500' : ''}`} />
              Alertas
            </span>
            {badgeCount > 0 && (
              <span
                className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${badgeClass}`}
              >
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenBackup();
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Database className="h-4 w-4" />
            <span>Backup</span>
          </button>

          <button
            type="button"
            onClick={togglePrivacyMode}
            className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              privacyMode
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            <span>{privacyMode ? 'Mostrar valores' : 'Ocultar valores'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Modo Claro' : 'Modo Escuro'}</span>
          </button>

          {user && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {user.name}
                  </p>
                  {isAdmin && (
                    <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-indigo-600 dark:text-indigo-300">
                      Admin
                    </span>
                  )}
                </div>
                <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                title="Sair"
                aria-label="Sair"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold">{currentNav.label}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSearch}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Buscar (Ctrl+K)"
              title="Buscar (Ctrl+K)"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Alertas"
              title="Alertas"
            >
              <Bell className={`h-4 w-4 ${criticalCount > 0 ? 'text-red-500' : ''}`} />
              {badgeCount > 0 && (
                <span
                  className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none ${badgeClass}`}
                >
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={togglePrivacyMode}
              className={`rounded-lg p-1.5 transition ${
                privacyMode
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label={privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
              title={privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onNewRecord}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
