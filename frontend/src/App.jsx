import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import TaskModal from './components/TaskModal';
import BackupModal from './components/BackupModal';
import GlobalSearchModal from './components/GlobalSearchModal';
import NotificationsPopover from './components/NotificationsPopover';
import ChangelogModal from './components/ChangelogModal';
import FeedbackModal from './components/FeedbackModal';
import AssistantDrawer from './components/AssistantDrawer';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import RoutineHubPage from './pages/RoutineHubPage';
import FinanceOverviewPage from './pages/FinanceOverviewPage';
import TransactionsPage from './pages/TransactionsPage';
import AccountsCardsPage from './pages/AccountsCardsPage';
import FuturePurchasesPage from './pages/FuturePurchasesPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const { user, loading: authLoading, logout } = useAuth();
  const [activePage, setActivePage] = useState('dashboard');
  const [routineSubTab, setRoutineSubTab] = useState('daily'); // 'daily' | 'tickets' | 'calendar'
  const [settingsTab, setSettingsTab] = useState('categories'); // 'categories' | 'preferences' | 'backup' | 'users'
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
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [notificationsSummary, setNotificationsSummary] = useState(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [transactionFocus, setTransactionFocus] = useState(null);
  const [financesFocusMonth, setFinancesFocusMonth] = useState(null);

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
      setChangelogOpen(false);
      setFeedbackOpen(false);
      setAssistantOpen(false);
      setActivePage('dashboard');
      setRoutineSubTab('daily');
      setSettingsTab('categories');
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

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const handleDataChanged = useCallback(async () => {
    await loadSharedData();
    bumpRefresh();
  }, [loadSharedData, bumpRefresh]);

  // Listen to global refresh events dispatched by AssistantDrawer
  useEffect(() => {
    if (!user) return undefined;
    function handleGlobalUpdate() {
      handleDataChanged();
    }
    window.addEventListener('rotina:data-updated', handleGlobalUpdate);
    return () => window.removeEventListener('rotina:data-updated', handleGlobalUpdate);
  }, [user, handleDataChanged]);

  // Maps both new top-nav keys and legacy sub-route shortcuts cleanly
  function navigateTo(target) {
    if (target === 'routines') {
      setRoutineSubTab('daily');
      setActivePage('routine');
      return;
    }
    if (target === 'tickets') {
      setRoutineSubTab('tickets');
      setActivePage('routine');
      return;
    }
    if (target === 'calendar') {
      setRoutineSubTab('calendar');
      setActivePage('routine');
      return;
    }
    if (target === 'finances') {
      setActivePage('accounts');
      return;
    }
    if (target === 'categories') {
      setSettingsTab('categories');
      setActivePage('settings');
      return;
    }
    if (target === 'settings') {
      setActivePage('settings');
      return;
    }
    setActivePage(target);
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

  async function handleOpenTaskById(taskOrId) {
    const id = typeof taskOrId === 'object' ? taskOrId?.id : taskOrId;
    setRoutineSubTab('tickets');
    setActivePage('routine');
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

  function handleOpenTransactionFocus(txOrFilter) {
    const month = txOrFilter?.month
      ? String(txOrFilter.month).slice(0, 7)
      : txOrFilter?.date
      ? String(txOrFilter.date).slice(0, 7)
      : null;
    setTransactionFocus({
      month,
      search: txOrFilter?.search ?? txOrFilter?.description ?? '',
      type: txOrFilter?.type ?? '',
      source: txOrFilter?.source ?? '',
      nonce: Date.now(),
    });
    setActivePage('transactions');
  }

  function handleOpenInvoiceFocus(inv) {
    setFinancesFocusMonth({
      month: inv?.period || null,
      nonce: Date.now(),
    });
    setActivePage('cards');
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
      case 'routine':
        return (
          <RoutineHubPage
            activeSubTab={routineSubTab}
            onSubTabChange={setRoutineSubTab}
            categories={taskCategories}
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={handleDataChanged}
          />
        );
      case 'finance':
        return (
          <FinanceOverviewPage
            user={user}
            categories={categories}
            accounts={accounts}
            refreshKey={refreshKey}
            onFinanceChanged={handleDataChanged}
            onNavigate={navigateTo}
            onNavigateTransactions={handleOpenTransactionFocus}
          />
        );
      case 'transactions':
        return (
          <TransactionsPage
            categories={categories}
            accounts={accounts}
            creditCards={creditCards}
            refreshKey={refreshKey}
            focusTarget={transactionFocus}
            onFinanceChanged={handleDataChanged}
            onNavigateTickets={() => navigateTo('tickets')}
          />
        );
      case 'accounts':
      case 'finances':
        return (
          <AccountsCardsPage
            view="accounts"
            accounts={accounts}
            creditCards={creditCards}
            categories={categories}
            refreshKey={refreshKey}
            focusMonth={financesFocusMonth}
            onFinanceChanged={handleDataChanged}
            onNavigateTransactions={handleOpenTransactionFocus}
          />
        );
      case 'cards':
        return (
          <AccountsCardsPage
            view="cards"
            accounts={accounts}
            creditCards={creditCards}
            categories={categories}
            refreshKey={refreshKey}
            focusMonth={financesFocusMonth}
            onFinanceChanged={handleDataChanged}
            onNavigateTransactions={handleOpenTransactionFocus}
          />
        );
      case 'wishlist':
        return (
          <FuturePurchasesPage
            categories={categories}
            accounts={accounts}
            creditCards={creditCards}
            refreshKey={refreshKey}
            onChanged={handleDataChanged}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            currentUser={user}
            categories={categories}
            activeTab={settingsTab}
            onTabChange={setSettingsTab}
            onCategoriesChanged={handleDataChanged}
            onOpenBackup={() => setBackupModalOpen(true)}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
          />
        );
      case 'dashboard':
      default:
        return (
          <DashboardPage
            categories={taskCategories}
            refreshKey={refreshKey}
            onNavigate={navigateTo}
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
      onNavigate={navigateTo}
      onNewRecord={() => openNewRecord()}
      onOpenSearch={() => {
        setNotificationsOpen(false);
        setSearchOpen(true);
      }}
      onOpenNotifications={() => {
        setSearchOpen(false);
        setNotificationsOpen(true);
        loadNotifications();
      }}
      onOpenAssistant={() => {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setAssistantOpen((v) => !v);
      }}
      onOpenChangelog={() => setChangelogOpen(true)}
      onOpenFeedback={() => setFeedbackOpen(true)}
      notificationCounts={notificationsSummary?.counts}
      user={user}
      onLogout={logout}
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
        onSelectRoutine={() => navigateTo('routines')}
        onSelectTransaction={handleOpenTransactionFocus}
        onSelectCategory={() => navigateTo('categories')}
        onSelectFuturePurchase={() => navigateTo('wishlist')}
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

      <ChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />

      <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      <AssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        isAdmin={user?.role === 'admin'}
        onOpenSettings={() => {
          setAssistantOpen(false);
          setSettingsTab('integrations');
          setActivePage('settings');
        }}
      />
    </Layout>
  );
}
