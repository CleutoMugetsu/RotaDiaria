import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  BarChart3,
  ArrowLeftRight,
  Landmark,
  CreditCard,
  ShoppingBag,
  Plus,
  Menu,
  X,
  Search,
  Bell,
  Eye,
  EyeOff,
  Settings,
  ScrollText,
  MessageSquare,
  MessageSquareHeart,
  LogOut,
  Layers,
  ChevronDown,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { getInitials } from '../lib/constants';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'routine', label: 'Rotina', icon: CheckSquare },
  { id: 'finance', label: 'Financeiro', icon: BarChart3 },
  { id: 'transactions', label: 'Lançamentos', icon: ArrowLeftRight },
  {
    id: 'finances',
    label: 'Finanças',
    icon: Landmark,
    children: [
      {
        id: 'accounts',
        label: 'Contas',
        description: 'Saldos e extratos bancários',
        icon: Landmark,
      },
      {
        id: 'cards',
        label: 'Cartões de Crédito',
        description: 'Faturas e limites dos seus cartões',
        icon: CreditCard,
      },
    ],
  },
  { id: 'wishlist', label: 'Compras Futuras', icon: ShoppingBag },
];

export default function Layout({
  activePage,
  onNavigate,
  onNewRecord,
  onOpenSearch,
  onOpenNotifications,
  onOpenAssistant,
  onOpenChangelog,
  onOpenFeedback,
  notificationCounts,
  user,
  onLogout,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [financesOpen, setFinancesOpen] = useState(false);
  const avatarRef = useRef(null);
  const financesRef = useRef(null);
  const { privacyMode, togglePrivacyMode } = usePrivacy();

  const isAdmin = user?.role === 'admin';
  const criticalCount = notificationCounts?.critical || 0;
  const totalAlertCount = notificationCounts?.total || 0;
  const badgeCount = criticalCount > 0 ? criticalCount : totalAlertCount;
  const badgeClass =
    criticalCount > 0
      ? 'bg-red-500 text-white'
      : 'bg-amber-500 text-slate-950';

  useEffect(() => {
    if (!avatarOpen && !financesOpen) return undefined;
    function handleOutside(e) {
      if (avatarOpen && avatarRef.current && !avatarRef.current.contains(e.target)) {
        setAvatarOpen(false);
      }
      if (financesOpen && financesRef.current && !financesRef.current.contains(e.target)) {
        setFinancesOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') {
        setAvatarOpen(false);
        setFinancesOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [avatarOpen, financesOpen]);

  function handleNavClick(id) {
    onNavigate(id);
    setMobileMenuOpen(false);
    setFinancesOpen(false);
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: Mobile trigger + Brand + 6 Primary Nav Items */}
          <div className="flex min-w-0 items-center gap-3 lg:gap-6">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Abrir menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onOpenAssistant}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-indigo-500/60 dark:hover:text-indigo-400"
              aria-label="Abrir Assistente Rotina"
              title="Assistente Rotina"
            >
              <MessageSquare className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="flex shrink-0 items-center gap-2.5 text-left"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30">
                <Layers className="h-5 w-5" />
              </div>
              <span className="hidden text-sm font-bold tracking-tight sm:block">Rotina</span>
            </button>

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Navegação principal">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                if (item.children) {
                  const childActive = item.children.some((c) => c.id === activePage);
                  return (
                    <div key={item.id} className="relative" ref={financesRef}>
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarOpen(false);
                          setFinancesOpen((v) => !v);
                        }}
                        aria-haspopup="menu"
                        aria-expanded={financesOpen}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          childActive || financesOpen
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                            financesOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {financesOpen && (
                        <div
                          role="menu"
                          className="absolute left-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                        >
                          <div className="grid gap-0.5">
                            {item.children.map((child) => {
                              const ChildIcon = child.icon;
                              const isChildActive = activePage === child.id;
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  role="menuitem"
                                  onClick={() => handleNavClick(child.id)}
                                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                                    isChildActive
                                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                      isChildActive
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                                    }`}
                                  >
                                    <ChildIcon className="h-4 w-4" />
                                  </span>
                                  <span className="flex min-w-0 flex-col">
                                    <span className="text-xs font-semibold">{child.label}</span>
                                    <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                      {child.description}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Quick actions + Search + Privacy + Bell + Avatar Dropdown */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onNewRecord}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500"
              title="Novo Registro"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Novo</span>
            </button>

            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-500 transition hover:border-indigo-400 hover:text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:border-indigo-500/60 dark:hover:text-slate-100"
              aria-label="Buscar (Ctrl+K)"
              title="Buscar (Ctrl+K)"
            >
              <Search className="h-4 w-4" />
              <kbd className="hidden rounded border border-slate-300 bg-white px-1 py-0.5 font-sans text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 xl:inline">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={togglePrivacyMode}
              className={`rounded-xl border p-2 transition ${
                privacyMode
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-label={privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
              title={privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Alertas"
              title="Alertas"
            >
              <Bell className={`h-4 w-4 ${criticalCount > 0 ? 'text-red-500' : ''}`} />
              {badgeCount > 0 && (
                <span
                  className={`absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none ${badgeClass}`}
                >
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </button>

            {/* User Avatar Dropdown */}
            {user && (
              <div className="relative" ref={avatarRef}>
                <button
                  type="button"
                  onClick={() => {
                    setFinancesOpen(false);
                    setAvatarOpen((v) => !v);
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 pr-2 transition hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-indigo-500/60"
                  aria-haspopup="menu"
                  aria-expanded={avatarOpen}
                  aria-label="Menu do usuário"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-[11px] font-bold text-white">
                    {getInitials(user.name)}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                </button>

                {avatarOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {user.name}
                        </p>
                        {isAdmin && (
                          <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-indigo-600 dark:text-indigo-300">
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {user.email}
                      </p>
                    </div>

                    <div className="p-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAvatarOpen(false);
                          onNavigate('settings');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Settings className="h-4 w-4 text-slate-400" />
                        <span>Ajustes</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAvatarOpen(false);
                          onOpenChangelog?.();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <ScrollText className="h-4 w-4 text-slate-400" />
                        <span>Changelog</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAvatarOpen(false);
                          onOpenFeedback?.();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <MessageSquareHeart className="h-4 w-4 text-slate-400" />
                        <span>Feedback</span>
                      </button>
                    </div>

                    <div className="border-t border-slate-200 p-1.5 dark:border-slate-800">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAvatarOpen(false);
                          onLogout?.();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sair</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <nav
            className="border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 lg:hidden"
            aria-label="Menu mobile"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_ITEMS.flatMap((item) => {
                if (item.children) {
                  return item.children.map((child) => {
                    const ChildIcon = child.icon;
                    const active = activePage === child.id;
                    return (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => handleNavClick(child.id)}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <ChildIcon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{child.label}</span>
                      </button>
                    );
                  });
                }

                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
