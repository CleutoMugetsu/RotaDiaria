import { CheckSquare, Ticket, Calendar } from 'lucide-react';
import RoutinesPage from './RoutinesPage';
import TicketsPage from './TicketsPage';
import CalendarPage from './CalendarPage';

const SUB_TABS = [
  { id: 'daily', label: 'Rotina Diária', icon: CheckSquare },
  { id: 'tickets', label: 'Chamados', icon: Ticket },
  { id: 'calendar', label: 'Calendário', icon: Calendar },
];

export default function RoutineHubPage({
  activeSubTab = 'daily',
  onSubTabChange,
  categories,
  refreshKey,
  onEditTask,
  onNewRecord,
  onDataChanged,
}) {
  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSubTabChange?.(tab.id)}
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

      {activeSubTab === 'tickets' ? (
        <TicketsPage
          categories={categories}
          refreshKey={refreshKey}
          onEditTask={onEditTask}
          onNewRecord={onNewRecord}
          onDataChanged={onDataChanged}
        />
      ) : activeSubTab === 'calendar' ? (
        <CalendarPage
          categories={categories}
          refreshKey={refreshKey}
          onEditTask={onEditTask}
          onNewRecord={onNewRecord}
          onDataChanged={onDataChanged}
        />
      ) : (
        <RoutinesPage categories={categories} refreshKey={refreshKey} />
      )}
    </div>
  );
}
