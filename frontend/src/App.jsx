import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import TaskModal from './components/TaskModal';
import BackupModal from './components/BackupModal';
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

  useEffect(() => {
    if (user) {
      loadSharedData();
    } else {
      setCategories([]);
      setAccounts([]);
      setCreditCards([]);
      setActivePage('dashboard');
    }
  }, [user, loadSharedData]);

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
      />
    </Layout>
  );
}
