import {
  BarChart3,
  Calendar,
  CheckSquare,
  Home,
  Settings,
  Sparkles,
  Timer,
} from 'lucide-react';
import type { ScreenName } from '@/types';

interface SidebarProps {
  activeScreen: ScreenName;
  onNavigate: (screen: ScreenName) => void;
  userName: string;
  pendingCount: number;
  timerRunning: boolean;
}

const NAV_ITEMS: Array<{
  id: ScreenName;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'schedule', label: 'Schedule', icon: Calendar },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'focus', label: 'Focus Timer', icon: Timer },
  { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeScreen,
  onNavigate,
  userName,
  pendingCount,
  timerRunning,
}: SidebarProps) {
  return (
    <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-[#0F1416] border-r border-slate-200 dark:border-[#1E272B] z-30">
      <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-[#1E272B]">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          StudyFlow AI
        </span>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#14B8A6]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171F23] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'tasks' && pendingCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {pendingCount}
                </span>
              )}
              {item.id === 'focus' && timerRunning && (
                <span className="text-[11px] font-mono text-emerald-600 dark:text-[#14B8A6]">
                  Live
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-[#1E272B] space-y-1">
        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
          {userName}
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Made by Developer Sanidhya
        </div>
      </div>
    </aside>
  );
}
