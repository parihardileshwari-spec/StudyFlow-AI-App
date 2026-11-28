import {
  BarChart3,
  Calendar,
  CheckSquare,
  Home,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { ScreenName } from '@/types';

interface BottomNavProps {
  activeScreen: ScreenName;
  onNavigate: (screen: ScreenName) => void;
}

const MOBILE_TABS: Array<{ id: ScreenName; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'schedule', label: 'Schedule', icon: Calendar },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'assistant', label: 'AI', icon: Sparkles },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function BottomNav({ activeScreen, onNavigate }: BottomNavProps) {
  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-2.5 pt-1 pointer-events-none">
      <nav
        className="pointer-events-auto bg-white/95 dark:bg-[#131A1D]/95 backdrop-blur-md border border-slate-200 dark:border-[#1E272B] rounded-2xl shadow-lg px-1.5 py-1.5"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeScreen === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onNavigate(tab.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#14B8A6]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0 mb-0.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
