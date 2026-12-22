import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import Layout from './components/Layout';
import TaskModal from './components/TaskModal';
import CategoryModal from './components/CategoryModal';
import BackupModal from './components/BackupModal';
import DashboardPage from './pages/DashboardPage';
import RoutinesPage from './pages/RoutinesPage';
import TicketsPage from './pages/TicketsPage';
import CalendarPage from './pages/CalendarPage';
import PaymentsPage from './pages/PaymentsPage';

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [categories, setCategories] = useState([]);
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
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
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

  const loadCategories = useCallback(async () => {
    try {
      const list = await api.getCategories();
      setCategories(list || []);
    } catch (err) {
      console.error('Erro ao carregar categorias:', err);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  function bumpRefresh() {
    setRefreshKey((k) => k + 1);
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

  function handleTaskSaved() {
    bumpRefresh();
  }

  async function handleCategoriesChanged() {
    await loadCategories();
    bumpRefresh();
  }

  function renderPage() {
    switch (activePage) {
      case 'routines':
        return <RoutinesPage categories={categories} refreshKey={refreshKey} />;
      case 'tickets':
        return (
          <TicketsPage
            categories={categories}
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={bumpRefresh}
          />
        );
      case 'calendar':
        return (
          <CalendarPage
            categories={categories}
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={bumpRefresh}
          />
        );
      case 'payments':
        return (
          <PaymentsPage
            refreshKey={refreshKey}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={bumpRefresh}
          />
        );
      case 'dashboard':
      default:
        return (
          <DashboardPage
            categories={categories}
            refreshKey={refreshKey}
            onNavigate={setActivePage}
            onEditTask={openEditTask}
            onNewRecord={openNewRecord}
            onDataChanged={bumpRefresh}
          />
        );
    }
  }

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      onNewRecord={() => openNewRecord()}
      onOpenCategories={() => setCategoryModalOpen(true)}
      onOpenBackup={() => setBackupModalOpen(true)}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    >
      {renderPage()}

      <TaskModal
        isOpen={taskModalState.isOpen}
        onClose={closeTaskModal}
        onSaved={handleTaskSaved}
        categories={categories}
        initialTask={taskModalState.task}
        defaults={taskModalState.defaults}
      />

      <CategoryModal
        isOpen={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        categories={categories}
        onChanged={handleCategoriesChanged}
      />

      <BackupModal
        isOpen={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        onRestored={handleCategoriesChanged}
      />
    </Layout>
  );
}
