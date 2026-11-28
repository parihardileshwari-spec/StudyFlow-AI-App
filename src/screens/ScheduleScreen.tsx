import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { generateAISchedule } from '@/lib/ai';
import {
  findConflicts,
  findNextFreeSlot,
  formatLocalDate,
  getLiveBlockStatus,
  minutesToHHMM,
  timeToMinutes,
} from '@/lib/stats';
import type { AppData, ScheduleSession } from '@/types';

interface ScheduleScreenProps {
  data: AppData;
  now: Date;
  onAddSessionModal: (date: string) => void;
  onEditSessionModal: (session: ScheduleSession) => void;
  onToggleComplete: (id: string) => void;
  onUpdateSession: (id: string, patch: Partial<ScheduleSession>) => void;
  onDeleteSession: (id: string) => void;
  onReplaceDaySchedule: (date: string, sessions: Array<Omit<ScheduleSession, 'id'>>) => void;
  onStartFocus: (opts: {
    subjectId: string;
    title: string;
    durationMinutes?: number;
    taskId?: string;
    scheduleSessionId?: string;
  }) => void;
}

const TYPE_LABELS: Record<ScheduleSession['type'], string> = {
  deep_work: 'Deep Work',
  practice: 'Practice',
  review: 'Review',
  exam_prep: 'Exam Prep',
  lecture: 'Lecture',
};

export function ScheduleScreen({
  data,
  now,
  onAddSessionModal,
  onEditSessionModal,
  onToggleComplete,
  onUpdateSession,
  onDeleteSession,
  onReplaceDaySchedule,
  onStartFocus,
}: ScheduleScreenProps) {
  const todayStr = formatLocalDate(now);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [aiDirective, setAiDirective] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStrategy, setAiStrategy] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects],
  );

  const shiftSelectedDate = (deltaDays: number) => {
    const base = new Date(`${selectedDate}T12:00:00`);
    base.setDate(base.getDate() + deltaDays);
    setSelectedDate(formatLocalDate(base));
  };

  const selectedDateObj = useMemo(() => new Date(`${selectedDate}T12:00:00`), [selectedDate]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(selectedDateObj);
      d.setDate(d.getDate() + i);
      const iso = formatLocalDate(d);
      const sessions = data.schedule
        .filter((s) => s.date === iso)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      return {
        iso,
        weekday: d.toLocaleDateString(undefined, { weekday: 'short' }),
        dateLabel: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        sessions,
      };
    });
  }, [selectedDateObj, data.schedule]);

  const daySessions = useMemo(
    () =>
      data.schedule
        .filter((s) => s.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [data.schedule, selectedDate],
  );

  const handleGenerateSchedule = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiStrategy(null);
    try {
      const isToday = selectedDate === todayStr;
      const result = await generateAISchedule({
        date: selectedDate,
        currentTime: isToday ? now.toTimeString().slice(0, 5) : data.settings.preferredStudyStart,
        preferredStart: data.settings.preferredStudyStart,
        preferredEnd: data.settings.preferredStudyEnd,
        focusGoal: aiDirective.trim() || undefined,
        data,
      });
      onReplaceDaySchedule(selectedDate, result.sessions);
      setAiStrategy(result.strategySummary);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate schedule.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleShift15 = (session: ScheduleSession) => {
    const start = timeToMinutes(session.startTime) + 15;
    const end = timeToMinutes(session.endTime) + 15;
    if (end > 23 * 60 + 55) return;
    onUpdateSession(session.id, {
      startTime: minutesToHHMM(start),
      endTime: minutesToHHMM(end),
    });
  };

  const handleResolveOverlap = (session: ScheduleSession) => {
    const duration = Math.max(25, timeToMinutes(session.endTime) - timeToMinutes(session.startTime));
    const minStart =
      selectedDate === todayStr ? now.getHours() * 60 + now.getMinutes() : 8 * 60;
    const slot = findNextFreeSlot(
      data.schedule.filter((s) => s.id !== session.id),
      selectedDate,
      duration,
      minStart,
      23 * 60,
    );
    if (slot) {
      onUpdateSession(session.id, {
        startTime: slot.startTime,
        endTime: slot.endTime,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header matching screenshot */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Schedule
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Plan your study time</p>
        </div>
        <button
          onClick={() => onAddSessionModal(selectedDate)}
          className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New
        </button>
      </div>

      {/* Day | Week Segmented Switch */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-200/70 dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B]">
        <button
          onClick={() => setViewMode('day')}
          className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
            viewMode === 'day'
              ? 'bg-white dark:bg-[#1E282C] text-emerald-700 dark:text-[#14B8A6] shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Day
        </button>
        <button
          onClick={() => setViewMode('week')}
          className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
            viewMode === 'week'
              ? 'bg-white dark:bg-[#1E282C] text-emerald-700 dark:text-[#14B8A6] shadow-xs'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Week
        </button>
      </div>

      {/* Date Stepper */}
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={() => shiftSelectedDate(viewMode === 'day' ? -1 : -7)}
          className="w-9 h-9 rounded-full bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-emerald-500/50"
          aria-label="Previous"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {selectedDateObj.toLocaleDateString(undefined, { weekday: 'long' })}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {selectedDateObj.toLocaleDateString(undefined, {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </div>
        </div>

        <button
          onClick={() => shiftSelectedDate(viewMode === 'day' ? 1 : 7)}
          className="w-9 h-9 rounded-full bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-emerald-500/50"
          aria-label="Next"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* AI Real-Time Schedule Generator */}
      <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={aiDirective}
            onChange={(e) => setAiDirective(e.target.value)}
            placeholder="Ask Gemini AI to plan this day (e.g., 2h Math + 1h Algorithms)..."
            className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            onClick={handleGenerateSchedule}
            disabled={aiLoading}
            className="px-4 py-2 text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-[#14B8A6] border border-emerald-500/30 rounded-xl hover:bg-emerald-500/25 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            AI Auto-Schedule
          </button>
        </div>

        {aiStrategy && (
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-200">
            {aiStrategy}
          </div>
        )}
        {aiError && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-300">
            {aiError}
          </div>
        )}
      </div>

      {viewMode === 'day' ? (
        <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] overflow-hidden">
          {daySessions.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#182125] text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center mx-auto">
                <CalendarIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Nothing scheduled
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Add a study session to make the most of your day.
                </p>
              </div>
              <button
                onClick={() => onAddSessionModal(selectedDate)}
                className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add session
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E272B]">
              {daySessions.map((session) => {
                const sub = subjectMap.get(session.subjectId);
                const status = getLiveBlockStatus(session, now);
                const overlaps = findConflicts(data.schedule, session);
                const duration = Math.max(
                  0,
                  timeToMinutes(session.endTime) - timeToMinutes(session.startTime),
                );

                return (
                  <div
                    key={session.id}
                    className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      status === 'live'
                        ? 'bg-emerald-500/10'
                        : session.completed
                          ? 'opacity-60'
                          : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        onClick={() => onToggleComplete(session.id)}
                        className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          session.completed
                            ? 'bg-[#10B981] border-[#10B981] text-slate-950'
                            : 'border-slate-300 dark:border-[#2B373C] hover:border-[#10B981]'
                        }`}
                        aria-label={`Toggle ${session.title}`}
                      >
                        {session.completed && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                            {session.startTime} – {session.endTime}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{duration}m</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-xs"
                              style={{ backgroundColor: sub?.color || '#10B981' }}
                            />
                            {sub?.name || 'Subject'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{TYPE_LABELS[session.type]}</span>
                          {status === 'live' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-600 dark:text-[#14B8A6] font-semibold">
                                Active Now
                              </span>
                            </>
                          )}
                        </div>

                        <h4
                          className={`mt-1 text-base font-medium text-slate-900 dark:text-white ${
                            session.completed ? 'line-through' : ''
                          }`}
                        >
                          {session.title}
                        </h4>

                        {overlaps.length > 0 && !session.completed && (
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Overlaps with {overlaps[0].title}</span>
                            <button
                              onClick={() => handleResolveOverlap(session)}
                              className="underline font-medium"
                            >
                              Move to free slot
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!session.completed && (
                        <>
                          <button
                            onClick={() => handleShift15(session)}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 dark:border-[#263136] rounded-lg hover:bg-slate-50 dark:hover:bg-[#192226]"
                          >
                            +15m
                          </button>
                          <button
                            onClick={() =>
                              onStartFocus({
                                subjectId: session.subjectId,
                                title: session.title,
                                durationMinutes: Math.max(15, duration),
                                taskId: session.linkedTaskId,
                                scheduleSessionId: session.id,
                              })
                            }
                            className="px-3 py-1.5 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-lg flex items-center gap-1"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Focus
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => onEditSessionModal(session)}
                        className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-[#263136] rounded-lg"
                        aria-label="Edit session"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteSession(session.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500 border border-slate-200 dark:border-[#263136] rounded-lg"
                        aria-label="Delete session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* 7-Day Week Overview */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => (
            <div
              key={day.iso}
              className={`rounded-2xl bg-white dark:bg-[#131A1D] border p-3.5 flex flex-col justify-between space-y-3 ${
                day.iso === todayStr
                  ? 'border-[#10B981]'
                  : 'border-slate-200 dark:border-[#1E272B]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {day.weekday}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {day.dateLabel}
                  </div>
                </div>
                <button
                  onClick={() => onAddSessionModal(day.iso)}
                  className="p-1 rounded-lg text-slate-400 hover:text-[#10B981]"
                  aria-label={`Add session on ${day.dateLabel}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2 flex-1">
                {day.sessions.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-2">No sessions</p>
                ) : (
                  day.sessions.map((s) => {
                    const sub = subjectMap.get(s.subjectId);
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          setSelectedDate(day.iso);
                          setViewMode('day');
                        }}
                        className="w-full text-left p-2 rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] hover:border-emerald-500/40"
                      >
                        <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-xs"
                            style={{ backgroundColor: sub?.color || '#10B981' }}
                          />
                          {s.startTime}
                        </div>
                        <div className="text-xs font-medium text-slate-900 dark:text-white truncate mt-0.5">
                          {s.title}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
