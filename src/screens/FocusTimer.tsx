import { useState } from 'react';
import { Check, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { audioEngine } from '@/lib/audio';
import type { AppData, FocusSession } from '@/types';

export interface ActiveTimerState {
  running: boolean;
  phase: 'focus' | 'break';
  mode: FocusSession['mode'];
  durationMinutes: number;
  remainingSeconds: number;
  targetEndMs: number | null;
  startedAtIso: string | null;
  subjectId: string;
  taskId?: string;
  scheduleSessionId?: string;
  title: string;
  notes: string;
}

interface FocusTimerProps {
  data: AppData;
  timer: ActiveTimerState;
  onUpdateTimer: (updater: (prev: ActiveTimerState) => ActiveTimerState) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onCompleteEarly: () => void;
}


export function FocusTimer({
  data,
  timer,
  onUpdateTimer,
  onToggleRun,
  onReset,
  onCompleteEarly,
}: FocusTimerProps) {
  const [ambient, setAmbient] = useState<'none' | 'brown_noise' | 'rain' | 'binaural'>(() =>
    audioEngine.getActiveAmbient(),
  );
  const [volume, setVolume] = useState(0.25);

  const totalSeconds = Math.max(1, timer.durationMinutes * 60);
  const progress = Math.min(1, Math.max(0, (totalSeconds - timer.remainingSeconds) / totalSeconds));
  const mins = Math.floor(timer.remainingSeconds / 60);
  const secs = timer.remainingSeconds % 60;
  const displayClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const radius = 108;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const handleAmbientChange = (mode: 'none' | 'brown_noise' | 'rain' | 'binaural') => {
    setAmbient(mode);
    audioEngine.startAmbient(mode, volume);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    audioEngine.setAmbientVolume(val);
  };


  const currentSubject = data.subjects.find((s) => s.id === timer.subjectId);

  const presets = [
    { mode: 'pomodoro' as const, label: `Focus ${data.settings.pomodoroMinutes || 25}m`, minutes: data.settings.pomodoroMinutes || 25, phase: 'focus' as const },
    { mode: 'deep_work' as const, label: 'Deep 50m', minutes: 50, phase: 'focus' as const },
    { mode: 'sprint' as const, label: 'Sprint 90m', minutes: 90, phase: 'focus' as const },
    { mode: 'custom' as const, label: `Break ${data.settings.breakMinutes || 5}m`, minutes: data.settings.breakMinutes || 5, phase: 'break' as const },
    { mode: 'custom' as const, label: `Long ${data.settings.longBreakMinutes || 15}m`, minutes: data.settings.longBreakMinutes || 15, phase: 'break' as const },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Main Precision Timer */}
      <section className="lg:col-span-7 bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-between">
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] rounded-xl">
            {presets.map((p) => {
              const isActive =
                timer.phase === p.phase &&
                timer.durationMinutes === p.minutes &&
                (p.phase === 'break' || timer.mode === p.mode);
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    onUpdateTimer((prev) => ({
                      ...prev,
                      running: false,
                      phase: p.phase,
                      mode: p.mode,
                      durationMinutes: p.minutes,
                      remainingSeconds: p.minutes * 60,
                      targetEndMs: null,
                      startedAtIso: null,
                    }))
                  }
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white dark:bg-[#1E282C] text-emerald-700 dark:text-[#14B8A6] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Custom min</span>
            <input
              type="number"
              min={1}
              max={180}
              disabled={timer.running}
              value={timer.durationMinutes}
              onChange={(e) => {
                const m = Math.max(1, Math.min(180, Number(e.target.value) || 25));
                onUpdateTimer((prev) => ({
                  ...prev,
                  mode: 'custom',
                  durationMinutes: m,
                  remainingSeconds: m * 60,
                  targetEndMs: null,
                }));
              }}
              className="w-16 px-2 py-1 text-xs font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] disabled:opacity-50"
            />
          </div>
        </div>

        {/* Circular SVG Ring */}
        <div className="my-8 relative flex items-center justify-center">
          <svg className="w-64 h-64 -rotate-90" viewBox="0 0 240 240">
            <circle
              cx="120"
              cy="120"
              r={radius}
              strokeWidth="8"
              fill="none"
              className="stroke-slate-100 dark:stroke-[#1E272B]"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                stroke:
                  timer.phase === 'break'
                    ? '#14B8A6'
                    : currentSubject?.color || '#10B981',
                transition: 'stroke-dashoffset 0.35s linear',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {timer.phase === 'break' ? 'Recovery Break' : currentSubject?.code || 'Focus'}
            </span>
            <div className="mt-1 text-5xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
              {displayClock}
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
              {timer.title}
            </p>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReset}
            className="px-4 py-2.5 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-xl hover:bg-slate-50 dark:hover:bg-[#182125] flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            type="button"
            onClick={onToggleRun}
            className="px-7 py-2.5 text-sm font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center gap-2 whitespace-nowrap transition-colors"
          >
            {timer.running ? (
              <>
                <Pause className="w-4 h-4" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                {timer.remainingSeconds < totalSeconds ? 'Resume' : 'Start Focus'}
              </>
            )}
          </button>

          {timer.phase === 'focus' && timer.remainingSeconds < totalSeconds && (
            <button
              type="button"
              onClick={onCompleteEarly}
              className="px-4 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Log & Finish
            </button>
          )}
        </div>
      </section>

      {/* Binding, Soundscape & Scratchpad */}
      <section className="lg:col-span-5 bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl p-6 flex flex-col justify-between space-y-6">
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Session Binding & Soundscape
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Session Label
            </label>
            <input
              type="text"
              value={timer.title}
              onChange={(e) => onUpdateTimer((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Subject
              </label>
              <select
                value={timer.subjectId}
                onChange={(e) =>
                  onUpdateTimer((prev) => ({ ...prev, subjectId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              >
                {data.subjects.length === 0 && <option value="">General Study</option>}
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Link Task
              </label>
              <select
                value={timer.taskId || ''}
                onChange={(e) => {
                  const tid = e.target.value;
                  const found = data.tasks.find((t) => t.id === tid);
                  onUpdateTimer((prev) => ({
                    ...prev,
                    taskId: tid || undefined,
                    ...(found ? { title: found.title, subjectId: found.subjectId } : {}),
                  }));
                }}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              >
                <option value="">None</option>
                {data.tasks
                  .filter((t) => !t.completed)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Synthesized Web Audio Soundscape */}
          <div className="pt-2 border-t border-slate-200 dark:border-[#1E272B] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {ambient === 'none' ? (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#10B981]" />
                )}
                Synthesized Focus Audio
              </span>
              {ambient !== 'none' && (
                <input
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.05}
                  value={volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Ambient volume"
                  className="w-24 accent-[#10B981]"
                />
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['none', 'Silent'],
                  ['brown_noise', 'Brown Noise'],
                  ['rain', 'Soft Rain'],
                  ['binaural', '14Hz Focus'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleAmbientChange(id)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                    ambient === id
                      ? 'bg-emerald-500/15 border-[#10B981] text-emerald-700 dark:text-[#14B8A6]'
                      : 'border-slate-200 dark:border-[#1E272B] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#182125]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Scratchpad */}
          <div className="pt-2 border-t border-slate-200 dark:border-[#1E272B]">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Live Session Scratchpad
            </label>
            <textarea
              rows={4}
              value={timer.notes}
              onChange={(e) => onUpdateTimer((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Capture formulas, blockers, or breakthroughs while studying..."
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
            />
          </div>
        </div>

        {/* Recent Logged Sessions */}
        <div className="pt-4 border-t border-slate-200 dark:border-[#1E272B]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Recent Completed Blocks
          </p>
          <div className="space-y-1.5 max-h-28 overflow-y-auto">
            {data.focusSessions.slice(0, 3).map((fs) => (
              <div
                key={fs.id}
                className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
              >
                <span className="truncate pr-3">{fs.title}</span>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {fs.durationMinutes}m
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
