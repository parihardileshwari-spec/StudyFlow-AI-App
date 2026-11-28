import { useMemo, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Clock, Flame, Target, TrendingUp } from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  computeStreak,
  formatLocalDate,
  getRangeDailyBreakdown,
  getTodayFocusMinutes,
} from '@/lib/stats';
import type { ActiveTimerState } from '@/screens/FocusTimer';
import type { AppData } from '@/types';

interface ProgressScreenProps {
  data: AppData;
  now: Date;
  activeTimer: ActiveTimerState;
}

export function ProgressScreen({ data, now, activeTimer }: ProgressScreenProps) {
  const [range, setRange] = useState<7 | 30>(7);
  const [hoveredDay, setHoveredDay] = useState<{ label: string; mins: number } | null>(null);
  const todayStr = formatLocalDate(now);

  // Real-time seconds elapsed from currently running focus session
  const activeElapsedSeconds =
    activeTimer.running && activeTimer.phase === 'focus'
      ? Math.max(0, activeTimer.durationMinutes * 60 - activeTimer.remainingSeconds)
      : 0;
  const activeElapsedMins = Math.floor(activeElapsedSeconds / 60);

  const days = useMemo(() => getRangeDailyBreakdown(data, range, now), [data, range, now]);

  const totalRangeMinutes =
    days.reduce((sum, d) => sum + d.totalMinutes, 0) + activeElapsedMins;
  const dailyAvgMinutes = Math.round(totalRangeMinutes / range);
  const streak = useMemo(() => computeStreak(data, now), [data, now]);

  const todayTotalSecs = getTodayFocusMinutes(data, now) * 60 + activeElapsedSeconds;
  const targetSecs = Math.max(60, data.settings.dailyGoalMinutes * 60);
  const liveGoalPct = Math.min(100, Math.round((todayTotalSecs / targetSecs) * 100));
  const remainingSecs = Math.max(0, targetSecs - todayTotalSecs);
  const estimatedFinishDate = new Date(now.getTime() + remainingSecs * 1000);

  const goalsHitCount = days.filter((d) => {
    const mins = d.totalMinutes + (d.date === todayStr ? activeElapsedMins : 0);
    return mins >= data.settings.dailyGoalMinutes;
  }).length;

  const maxBarMinutes = Math.max(
    data.settings.dailyGoalMinutes,
    ...days.map((d) => d.totalMinutes + (d.date === todayStr ? activeElapsedMins : 0)),
    30,
  );

  // Subject breakdown
  const subjectStats = useMemo(() => {
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - (range - 1));
    const cutoffStr = formatLocalDate(cutoff);

    const bySub = new Map<string, number>();
    data.focusSessions.forEach((s) => {
      const dStr = formatLocalDate(new Date(s.startedAt));
      if (dStr >= cutoffStr) {
        bySub.set(s.subjectId, (bySub.get(s.subjectId) || 0) + s.durationMinutes);
      }
    });
    if (activeElapsedMins > 0 && activeTimer.subjectId) {
      bySub.set(
        activeTimer.subjectId,
        (bySub.get(activeTimer.subjectId) || 0) + activeElapsedMins,
      );
    }

    return data.subjects.map((sub) => {
      const mins = bySub.get(sub.id) || 0;
      const share =
        totalRangeMinutes > 0 ? Math.round((mins / totalRangeMinutes) * 100) : 0;
      return { ...sub, mins, share };
    });
  }, [data.subjects, data.focusSessions, now, range, activeElapsedMins, activeTimer.subjectId, totalRangeMinutes]);

  return (
    <div className="space-y-5">
      {/* Header matching screenshot */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Progress
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Track your study journey</p>
      </div>

      {/* 7 Days | 30 Days Segmented Switch */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-200/70 dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B]">
        <button
          onClick={() => setRange(7)}
          className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
            range === 7
              ? 'bg-white dark:bg-[#1E282C] text-emerald-700 dark:text-[#14B8A6] shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          7 Days
        </button>
        <button
          onClick={() => setRange(30)}
          className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
            range === 30
              ? 'bg-white dark:bg-[#1E282C] text-emerald-700 dark:text-[#14B8A6] shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          30 Days
        </button>
      </div>

      {/* 4-Card 2x2 / 4-col KPI Grid matching screenshot */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-[#0F7A63] to-[#0B4F42] text-white p-4 flex flex-col justify-between">
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center mb-3">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums">{totalRangeMinutes}m</div>
            <div className="text-xs text-emerald-100/85 mt-0.5">
              Total ({range === 7 ? 'week' : '30d'})
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col justify-between">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mb-3">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {dailyAvgMinutes}m
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Daily avg</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col justify-between">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mb-3">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {streak}d
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Current streak</div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex flex-col justify-between">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mb-3">
            <Target className="w-4 h-4" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {goalsHitCount}/{range}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Goals hit</div>
          </div>
        </div>
      </section>

      {/* Upgraded Real-Time Live Pace Tracker */}
      <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Real-Time Daily Pace
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {Math.floor(todayTotalSecs / 60)}m {String(todayTotalSecs % 60).padStart(2, '0')}s studied today · Target {data.settings.dailyGoalMinutes}m
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-[#14B8A6]">
            {liveGoalPct}%
          </span>
        </div>

        <div className="h-2.5 w-full bg-slate-100 dark:bg-[#0B0F11] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#10B981] transition-all duration-300"
            style={{ width: `${liveGoalPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {remainingSecs === 0
              ? 'Daily target achieved.'
              : `${Math.ceil(remainingSecs / 60)}m remaining to complete today's goal.`}
          </span>
          <span className="font-mono tabular-nums">
            {remainingSecs === 0
              ? 'Target locked'
              : activeTimer.running && activeTimer.phase === 'focus'
                ? `Goal ETA: ${estimatedFinishDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Start Focus Timer for live ETA'}
          </span>
        </div>
      </section>

      {/* Study Time Bar Chart */}
      <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Study time</h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {hoveredDay ? `${hoveredDay.label}: ${hoveredDay.mins}m` : `${totalRangeMinutes}m`}
          </span>
        </div>

        <div
          className={`grid gap-1.5 items-end h-40 pt-2 ${
            range === 7
              ? 'grid-cols-7'
              : 'grid-cols-[repeat(15,minmax(0,1fr))] sm:grid-cols-[repeat(30,minmax(0,1fr))]'
          }`}
        >
          {days.map((day, idx) => {
            const isToday = day.date === todayStr;
            const mins = day.totalMinutes + (isToday ? activeElapsedMins : 0);
            const pct = Math.max(mins > 0 ? 10 : 3, Math.round((mins / maxBarMinutes) * 100));
            return (
              <div
                key={day.date}
                onMouseEnter={() => setHoveredDay({ label: day.shortDate, mins })}
                onMouseLeave={() => setHoveredDay(null)}
                className="flex flex-col items-center justify-end h-full gap-1.5"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[26px] rounded-md transition-all duration-300 ${
                      mins > 0
                        ? isToday
                          ? 'bg-[#10B981]'
                          : 'bg-emerald-600/55 dark:bg-emerald-500/45'
                        : 'bg-slate-200/70 dark:bg-[#1E272B]'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                {(range === 7 || idx % 5 === 0 || isToday) && (
                  <span
                    className={`text-[10px] font-medium ${
                      isToday
                        ? 'text-emerald-600 dark:text-[#14B8A6] font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {range === 7 ? day.label : day.date.slice(8)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* By Subject Breakdown */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          By Subject
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5">
          {subjectStats.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-[#182125] text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mx-auto">
                <BookOpen className="w-5 h-5" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add subjects in Settings to track subject-wise focus breakdown.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {subjectStats.map((sub) => (
                <div key={sub.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs"
                        style={{ backgroundColor: sub.color }}
                      />
                      {sub.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {sub.mins}m · {sub.share}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 dark:bg-[#0B0F11] rounded-full overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${Math.max(sub.mins > 0 ? 4 : 0, sub.share)}%`,
                        backgroundColor: sub.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Milestones */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Milestones ({data.achievements.length}/{ACHIEVEMENT_CATALOG.length})
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ACHIEVEMENT_CATALOG.map((ach) => {
            const unlocked = data.achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-2xl p-4 border flex items-start gap-3 ${
                  unlocked
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'bg-white dark:bg-[#131A1D] border-slate-200 dark:border-[#1E272B] opacity-65'
                }`}
              >
                <div className="mt-0.5 shrink-0 text-[#10B981]">
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Award className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {ach.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {ach.description}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
