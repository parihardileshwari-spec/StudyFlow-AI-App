import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Play,
  Plus,
  Target,
  Zap,
} from 'lucide-react';
import {
  formatLocalDate,
  getLiveBlockStatus,
  getTodayFocusMinutes,
  getWeeklyDailyBreakdown,
  timeToMinutes,
} from '@/lib/stats';
import type { ActiveTimerState } from '@/screens/FocusTimer';
import type { AppData, ScreenName } from '@/types';

interface HomeScreenProps {
  data: AppData;
  now: Date;
  activeTimer: ActiveTimerState;
  onNavigate: (screen: ScreenName) => void;
  onStartFocus: (opts: {
    subjectId: string;
    title: string;
    durationMinutes?: number;
    taskId?: string;
    scheduleSessionId?: string;
  }) => void;
  onToggleTask: (id: string) => void;
  onOpenNewTask: () => void;
  onOpenNewSession: () => void;
}

function formatDurationCompact(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export function HomeScreen({
  data,
  now,
  activeTimer,
  onNavigate,
  onStartFocus,
  onToggleTask,
  onOpenNewTask,
  onOpenNewSession,
}: HomeScreenProps) {
  const todayStr = formatLocalDate(now);
  const subjectMap = new Map(data.subjects.map((s) => [s.id, s]));

  // Live elapsed minutes inside active running focus session
  const activeElapsedMins =
    activeTimer.running && activeTimer.phase === 'focus'
      ? Math.floor((activeTimer.durationMinutes * 60 - activeTimer.remainingSeconds) / 60)
      : 0;

  const loggedTodayMins = getTodayFocusMinutes(data, now);
  const effectiveTodayMins = loggedTodayMins + activeElapsedMins;
  const targetMins = Math.max(15, data.settings.dailyGoalMinutes);
  const goalPct = Math.min(100, Math.round((effectiveTodayMins / targetMins) * 100));
  const remainingMins = Math.max(0, targetMins - effectiveTodayMins);

  const todaySessions = data.schedule
    .filter((s) => s.date === todayStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const todayCompletedTasks = data.tasks.filter(
    (t) => t.completed && t.completedAt && formatLocalDate(new Date(t.completedAt)) === todayStr,
  ).length;

  const pendingTasks = data.tasks
    .filter((t) => !t.completed)
    .sort((a, b) => {
      const rank = { high: 0, medium: 1, low: 2 };
      if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
      return a.dueDate.localeCompare(b.dueDate);
    });

  const weekly = getWeeklyDailyBreakdown(data, now);
  const weeklyTotal = weekly.reduce((acc, d) => acc + d.totalMinutes, 0) + activeElapsedMins;
  const maxWeekMin = Math.max(targetMins, ...weekly.map((d) => d.totalMinutes), 30);

  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  // Ring geometry
  const ringR = 40;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - goalPct / 100);

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{dateLabel}</p>
        <h2 className="mt-0.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {greeting}, {data.settings.userName || 'Student'}!
        </h2>
      </div>

      {/* Hero Daily Study Goal Card + Quick Add */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F7A63] to-[#0A4A3E] text-white p-6 flex items-center gap-6">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
              <circle
                cx="48"
                cy="48"
                r={ringR}
                strokeWidth="7"
                fill="none"
                className="stroke-black/25"
              />
              <circle
                cx="48"
                cy="48"
                r={ringR}
                strokeWidth="7"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                className="stroke-emerald-300 transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-bold font-mono tabular-nums">{goalPct}%</span>
              <span className="text-[11px] text-emerald-100/80">goal</span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold tracking-wider text-emerald-100/80 uppercase">
              Daily Study Goal
            </p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-3xl font-bold font-mono tabular-nums">
                {effectiveTodayMins}m
              </span>
              <span className="text-sm text-emerald-100/80 font-mono tabular-nums">
                of {formatDurationCompact(targetMins)} target
              </span>
            </div>
            <p className="text-xs text-emerald-100/90 font-mono tabular-nums">
              {remainingMins === 0
                ? 'Target reached today'
                : `${formatDurationCompact(remainingMins)} to go`}
              {activeTimer.running && activeTimer.phase === 'focus'
                ? ` · Live timer ${String(Math.floor(activeTimer.remainingSeconds / 60)).padStart(2, '0')}:${String(activeTimer.remainingSeconds % 60).padStart(2, '0')}`
                : ''}
            </p>
          </div>
        </section>

        {/* Quick Add 3-Card Row */}
        <section className="lg:col-span-5 flex flex-col justify-between">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase mb-2.5">
            Quick Add
          </p>
          <div className="grid grid-cols-3 gap-3 flex-1">
            <button
              onClick={() => onNavigate('focus')}
              className="rounded-2xl bg-gradient-to-br from-[#0F7A63] to-[#0B5244] text-white p-4 text-left flex flex-col justify-between hover:brightness-110 transition-all"
            >
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
              <div className="mt-3">
                <div className="text-sm font-semibold">Focus</div>
                <div className="text-[11px] text-emerald-100/80">Start timer</div>
              </div>
            </button>

            <button
              onClick={onOpenNewTask}
              className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 text-left flex flex-col justify-between hover:border-emerald-500/50 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="mt-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">New task</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Homework</div>
              </div>
            </button>

            <button
              onClick={onOpenNewSession}
              className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 text-left flex flex-col justify-between hover:border-emerald-500/50 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="mt-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">Session</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Schedule</div>
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* Today's Overview 3-Card Row + This Week Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-5 flex flex-col justify-between">
          <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase mb-2.5">
            Today&apos;s Overview
          </p>
          <div className="grid grid-cols-3 gap-3 flex-1">
            <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col items-center justify-center text-center">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mb-2">
                <Clock className="w-4 h-4" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {effectiveTodayMins}m
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Studied</div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col items-center justify-center text-center">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2">
                <Target className="w-4 h-4" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {todaySessions.length}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Sessions</div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col items-center justify-center text-center">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mb-2">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {todayCompletedTasks}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Done</div>
            </div>
          </div>
        </section>

        {/* This Week Chart */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">This week</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {weeklyTotal}m total
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
            {weekly.map((day) => {
              const isToday = day.date === todayStr;
              const mins = day.totalMinutes + (isToday ? activeElapsedMins : 0);
              const pct = Math.max(mins > 0 ? 12 : 4, Math.round((mins / maxWeekMin) * 100));
              return (
                <div key={day.date} className="flex flex-col items-center justify-end h-full gap-1.5">
                  <div className="w-full max-w-[28px] flex-1 flex items-end justify-center">
                    <div
                      title={`${day.shortDate}: ${mins}m`}
                      className={`w-full rounded-md transition-all duration-300 ${
                        mins > 0
                          ? isToday
                            ? 'bg-[#10B981]'
                            : 'bg-emerald-600/50 dark:bg-emerald-500/40'
                          : 'bg-slate-200/70 dark:bg-[#1E272B]'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      isToday
                        ? 'text-emerald-600 dark:text-[#14B8A6] font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Today's Sessions & Pending Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's Sessions */}
        <section className="lg:col-span-6 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
              Today&apos;s Sessions
            </p>
            <button
              onClick={() => onNavigate('schedule')}
              className="text-xs font-medium text-emerald-600 dark:text-[#14B8A6] flex items-center gap-1 hover:underline"
            >
              Schedule
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5">
            {todaySessions.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-[#182125] text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mx-auto">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    No sessions today
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Plan your day by adding study sessions.
                  </p>
                </div>
                <button
                  onClick={onOpenNewSession}
                  className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add session
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E272B]">
                {todaySessions.map((session) => {
                  const sub = subjectMap.get(session.subjectId);
                  const status = getLiveBlockStatus(session, now);
                  return (
                    <div
                      key={session.id}
                      className={`py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 ${
                        status === 'completed' ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums">
                            {session.startTime}–{session.endTime}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{sub?.code || 'STUDY'}</span>
                          {status === 'live' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-600 dark:text-[#14B8A6] font-medium">
                                Live
                              </span>
                            </>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white truncate">
                          {session.title}
                        </p>
                      </div>

                      {!session.completed && (
                        <button
                          onClick={() =>
                            onStartFocus({
                              subjectId: session.subjectId,
                              title: session.title,
                              durationMinutes: Math.max(
                                15,
                                timeToMinutes(session.endTime) - timeToMinutes(session.startTime),
                              ),
                              taskId: session.linkedTaskId,
                              scheduleSessionId: session.id,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-[#14B8A6] rounded-lg hover:bg-emerald-500/25 flex items-center gap-1 shrink-0"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Start
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Pending Tasks */}
        <section className="lg:col-span-6 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
              Pending Tasks
            </p>
            <button
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-emerald-600 dark:text-[#14B8A6] flex items-center gap-1 hover:underline"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5">
            {pendingTasks.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-[#182125] text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    All caught up!
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    You have no pending tasks. Nice work.
                  </p>
                </div>
                <button
                  onClick={onOpenNewTask}
                  className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add task
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E272B]">
                {pendingTasks.slice(0, 4).map((task) => {
                  const sub = subjectMap.get(task.subjectId);
                  return (
                    <div key={task.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          onClick={() => onToggleTask(task.id)}
                          className="mt-0.5 text-slate-400 hover:text-[#10B981] shrink-0"
                          aria-label={`Complete ${task.title}`}
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {task.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {sub?.code || 'GEN'} · {task.dueDate} · {task.estimatedMinutes}m
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          onStartFocus({
                            subjectId: task.subjectId,
                            title: task.title,
                            durationMinutes: Math.min(60, task.estimatedMinutes),
                            taskId: task.id,
                          })
                        }
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-[#263136] rounded-lg hover:bg-slate-50 dark:hover:bg-[#192226] shrink-0"
                      >
                        Focus
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
