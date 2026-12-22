import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import TaskModal from './components/TaskModal';
import BackupModal from './components/BackupModal';
import GlobalSearchModal from './components/GlobalSearchModal';
import NotificationsPopover from './components/NotificationsPopover';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import RoutinesPage from './pages/RoutinesPage';
import TicketsPage from './pages/TicketsPage';
import CalendarPage from './pages/CalendarPage';
import FinancePage from './pages/FinancePage';
import CategoriesPage from './pages/CategoriesPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const { user, loading: authLoading, logout } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [creditCards, setCreditCards] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Dark Mode by default
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('rotina-theme');
    return saved ? saved === 'dark' : true;
  });

  // Global modals
  const [taskModalState, setTaskModalState] = useState({
    isOpen: false,
    task: null,
    defaults: null,
  });
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsSummary, setNotificationsSummary] = useState(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [financeFocus, setFinanceFocus] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('rotina-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const loadSharedData = useCallback(async () => {
    if (!user) return;
    try {
      const [catList, accList, cardList] = await Promise.all([
        api.getCategories(),
        api.getAccounts(),
        api.getCreditCards(),
      ]);
      setCategories(catList || []);
      setAccounts(accList || []);
      setCreditCards(cardList || []);
    } catch (err) {
      console.error('Erro ao carregar dados iniciais:', err);
    }
  }, [user]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      setNotificationsLoading(true);
      const data = await api.getNotificationsSummary();
      setNotificationsSummary(data || null);
    } catch (err) {
      console.error('Erro ao carregar alertas:', err);
    } finally {
      setNotificationsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadSharedData();
    } else {
      setCategories([]);
      setAccounts([]);
      setCreditCards([]);
      setNotificationsSummary(null);
      setSearchOpen(false);
      setNotificationsOpen(false);
      setActivePage('dashboard');
    }
  }, [user, loadSharedData]);

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user, refreshKey, loadNotifications]);

  // Global Ctrl+K / Cmd+K shortcut for search
  useEffect(() => {
    if (!user) return undefined;
    function handleKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNotificationsOpen(false);
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user]);

  async function handleOpenTaskById(taskOrId) {
    const id = typeof taskOrId === 'object' ? taskOrId?.id : taskOrId;
    setActivePage('tickets');
    if (!id) return;
    try {
      const fullTask = await api.getTask(id);
      openEditTask(fullTask);
    } catch {
      if (typeof taskOrId === 'object' && taskOrId) {
        openEditTask(taskOrId);
      }
    }
  }

  function handleOpenTransactionFocus(tx) {
    const month = tx?.date ? String(tx.date).slice(0, 7) : null;
    setFinanceFocus({
      month,
      search: tx?.description || '',
      nonce: Date.now(),
    });
    setActivePage('finance');
  }

  function handleOpenInvoiceFocus(inv) {
    setFinanceFocus({
      month: inv?.period || null,
      search: '',
      nonce: Date.now(),
    });
    setActivePage('finance');
  }

  function bumpRefresh() {
    setRefreshKey((k) => k + 1);
  }

  async function handleDataChanged() {
    await loadSharedData();
    bumpRefresh();
  }

  function openNewRecord(defaults = null) {
    setTaskModalState({ isOpen: true, task: null, defaults });
  }

  function openEditTask(task) {
    setTaskModalState({ isOpen: true, task, defaults: null });
  }

  function closeTaskModal() {
    setTaskModalState({ isOpen: false, task: null, defaults: null });
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Carregando...
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const taskCategories = categories.filter((c) => c.type === 'task' || c.type === 'both');

  function renderPage() {
    switch (activePage) {
      case 'routines':
        return <RoutinesPage categories={taskCategories} refreshKey={refreshKey} />;
      case 'tickets':
        return (
          <TicketsPage
            categories={taskCategories}
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={bumpRefresh}
          />
        );
      case 'calendar':
        return (
          <CalendarPage
            categories={taskCategories}
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={handleDataChanged}
          />
        );
      case 'finance':
        return (
          <FinancePage
            categories={categories}
            accounts={accounts}
            creditCards={creditCards}
            refreshKey={refreshKey}
            focusTarget={financeFocus}
            onFinanceChanged={handleDataChanged}
            onNavigateTickets={() => setActivePage('tickets')}
          />
        );
      case 'categories':
        return <CategoriesPage categories={categories} onChanged={handleDataChanged} />;
      case 'settings':
        return user?.role === 'admin' ? (
          <SettingsPage currentUser={user} />
        ) : (
          <DashboardPage
            categories={taskCategories}
            refreshKey={refreshKey}
            onNavigate={setActivePage}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={handleDataChanged}
          />
        );
      case 'dashboard':
      default:
        return (
          <DashboardPage
            categories={taskCategories}
            refreshKey={refreshKey}
            onNavigate={setActivePage}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={handleDataChanged}
          />
        );
    }
  }

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      onNewRecord={() => openNewRecord()}
      onOpenBackup={() => setBackupModalOpen(true)}
      onOpenSearch={() => {
        setNotificationsOpen(false);
        setSearchOpen(true);
      }}
      onOpenNotifications={() => {
        setSearchOpen(false);
        setNotificationsOpen(true);
        loadNotifications();
      }}
      notificationCounts={notificationsSummary?.counts}
      user={user}
      onLogout={logout}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    >
      {renderPage()}

      <TaskModal
        isOpen={taskModalState.isOpen}
        onClose={closeTaskModal}
        onSaved={handleDataChanged}
        categories={taskCategories.length > 0 ? taskCategories : categories}
        accounts={accounts}
        creditCards={creditCards}
        initialTask={taskModalState.task}
        defaults={taskModalState.defaults}
      />

      <BackupModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        onRestored={handleDataChanged}
        isAdmin={user?.role === 'admin'}
      />

      <GlobalSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTask={handleOpenTaskById}
        onSelectRoutine={() => setActivePage('routines')}
        onSelectTransaction={handleOpenTransactionFocus}
        onSelectCategory={() => setActivePage('categories')}
      />

      <NotificationsPopover
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        summary={notificationsSummary}
        loading={notificationsLoading}
        onRefresh={loadNotifications}
        onSelectTask={handleOpenTaskById}
        onSelectTransaction={handleOpenTransactionFocus}
        onSelectInvoice={handleOpenInvoiceFocus}
      />
    </Layout>
  );
}
