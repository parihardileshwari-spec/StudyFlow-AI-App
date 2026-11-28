import { useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  Coffee,
  Download,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { computeStreak } from '@/lib/stats';
import type { AppData, Subject, UserSettings } from '@/types';

interface SettingsScreenProps {
  data: AppData;
  canInstall: boolean;
  onPromptInstall: () => Promise<boolean>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onAddSubject: (subject: Omit<Subject, 'id'>) => void;
  onUpdateSubject: (id: string, patch: Partial<Subject>) => void;
  onDeleteSubject: (id: string) => void;
  onImportData: (rawJson: string) => boolean;
  onResetData: () => void;
}

const COLORS = ['#10B981', '#2563EB', '#D97706', '#7C3AED', '#DC2626', '#0284C7'];

export function SettingsScreen({
  data,
  canInstall,
  onPromptInstall,
  onUpdateSettings,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onImportData,
  onResetData,
}: SettingsScreenProps) {
  const [addingSubject, setAddingSubject] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newExam, setNewExam] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const streak = computeStreak(data);
  const doneTasks = data.tasks.filter((t) => t.completed).length;

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddSubject({
      name: newName.trim(),
      code: newCode.trim() || 'COURSE',
      color: COLORS[data.subjects.length % COLORS.length],
      targetHoursPerWeek: 6,
      examDate: newExam || undefined,
    });
    setNewName('');
    setNewCode('');
    setNewExam('');
    setAddingSubject(false);
  };

  const handleToggleReminders = async () => {
    if (data.settings.notificationsEnabled) {
      onUpdateSettings({ notificationsEnabled: false });
      return;
    }
    if (typeof Notification === 'undefined') {
      setStatusMsg('Notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    onUpdateSettings({ notificationsEnabled: perm === 'granted' });
    setStatusMsg(
      perm === 'granted'
        ? 'Session reminders enabled.'
        : 'Browser notification permission declined.',
    );
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Backup exported.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = onImportData(text);
    setStatusMsg(ok ? 'Backup imported cleanly.' : 'Invalid StudyFlow backup file.');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header matching screenshot */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Customize your study companion
        </p>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-[#14B8A6] flex items-center justify-between">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} className="underline font-medium">
            Dismiss
          </button>
        </div>
      )}

      {/* Profile Card */}
      <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[#10B981] text-slate-950 flex items-center justify-center shrink-0">
          <User className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={data.settings.userName}
            onChange={(e) => onUpdateSettings({ userName: e.target.value })}
            aria-label="Your display name"
            className="w-full bg-transparent text-base font-bold text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-[#10B981]"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            {streak}d streak · {doneTasks} tasks done
          </p>
        </div>
      </section>

      {/* APPEARANCE */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Appearance
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-3 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'light' })}
            className={`py-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
              data.settings.theme === 'light'
                ? 'border-[#10B981] bg-emerald-500/10 text-emerald-700'
                : 'border-slate-200 dark:border-[#1E272B] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Sun className="w-4 h-4" />
            Light
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'dark' })}
            className={`py-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
              data.settings.theme === 'dark'
                ? 'border-[#10B981] bg-emerald-500/10 text-[#14B8A6]'
                : 'border-slate-200 dark:border-[#1E272B] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Moon className="w-4 h-4" />
            Dark
          </button>
        </div>
      </section>

      {/* STUDY PREFERENCES */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Study Preferences
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 space-y-5">
          {/* Daily Goal Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-[#10B981]" />
                Daily goal
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#10B981]">
                {data.settings.dailyGoalMinutes} min
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={480}
              step={15}
              value={data.settings.dailyGoalMinutes}
              onChange={(e) => onUpdateSettings({ dailyGoalMinutes: Number(e.target.value) })}
              className="w-full accent-[#10B981]"
            />
          </div>

          {/* 3 Duration Steppers */}
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                ['FOCUS', 'pomodoroMinutes', 5, 120],
                ['BREAK', 'breakMinutes', 1, 30],
                ['LONG', 'longBreakMinutes', 5, 45],
              ] as const
            ).map(([label, key, minVal, maxVal]) => {
              const current = data.settings[key];
              return (
                <div key={key} className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Coffee className="w-3 h-3" />
                    {label}
                  </div>
                  <div className="flex items-center justify-between px-2 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ [key]: Math.max(minVal, current - 1) })
                      }
                      className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      aria-label={`Decrease ${label}`}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {current}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ [key]: Math.min(maxVal, current + 1) })
                      }
                      className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      aria-label={`Increase ${label}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Reminders Toggle */}
          <div className="pt-2 border-t border-slate-200 dark:border-[#1E272B] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#182125] text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Reminders
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Notify before sessions (where supported)
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleReminders()}
              role="switch"
              aria-checked={data.settings.notificationsEnabled}
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                data.settings.notificationsEnabled
                  ? 'bg-[#10B981]'
                  : 'bg-slate-300 dark:bg-[#263136]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  data.settings.notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* AI ASSISTANT STATUS (Server-side Gemini API — no API key input UI) */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          AI Assistant
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 font-medium">
              <Sparkles className="w-4 h-4 text-[#10B981]" />
              <span>Gemini AI Engine</span>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-[#14B8A6] text-[11px] font-medium">
              <Check className="w-3 h-3" />
              Connected
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            AI requests run server-side using the Gemini API key configured in code or Secrets.
          </p>
        </div>
      </section>

      {/* SUBJECTS */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Subjects ({data.subjects.length})
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 space-y-3">
          {data.subjects.length === 0 ? (
            <div className="py-4 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-[#10B981] mx-auto" />
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                No subjects yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add subjects to organize sessions, tasks, and notes.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E272B]">
              {data.subjects.map((sub) => (
                <div
                  key={sub.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: sub.color }}
                    />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {sub.name}
                    </span>
                    <span className="text-xs font-mono text-slate-400">{sub.code}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="date"
                      value={sub.examDate || ''}
                      onChange={(e) =>
                        onUpdateSubject(sub.id, { examDate: e.target.value || undefined })
                      }
                      aria-label={`Exam date for ${sub.name}`}
                      className="px-2 py-1 text-[11px] font-mono rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
                    />
                    <button
                      type="button"
                      onClick={() => onDeleteSubject(sub.id)}
                      className="p-1 text-slate-400 hover:text-red-500"
                      aria-label={`Delete ${sub.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {addingSubject ? (
            <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Subject name..."
                className="sm:col-span-5 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              />
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="Code"
                className="sm:col-span-3 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              />
              <input
                type="date"
                value={newExam}
                onChange={(e) => setNewExam(e.target.value)}
                className="sm:col-span-2 px-2 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              />
              <button
                type="submit"
                className="sm:col-span-2 px-3 py-2 text-xs font-semibold bg-[#10B981] text-slate-950 rounded-xl"
              >
                Save
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingSubject(true)}
              className="w-full py-2.5 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add subject
            </button>
          )}
        </div>
      </section>

      {/* INSTALL APP */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Install App
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex items-center justify-between gap-3">
          {canInstall ? (
            <>
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Install StudyFlow AI on your home screen for quick offline access.
              </span>
              <button
                type="button"
                onClick={() => void onPromptInstall()}
                className="px-3.5 py-2 text-xs font-semibold bg-[#10B981] text-slate-950 rounded-xl flex items-center gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Check className="w-4 h-4 text-[#10B981]" />
              <span>StudyFlow AI is ready as a web app on this device.</span>
            </div>
          )}
        </div>
      </section>

      {/* ABOUT */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          About
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">App name</span>
            <span className="font-semibold text-slate-900 dark:text-white">StudyFlow AI</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">Version</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white">1.0.0</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">Made by</span>
            <span className="font-semibold text-slate-900 dark:text-white">
              Developer Sanidhya
            </span>
          </div>
        </div>
      </section>

      {/* DATA */}
      <section className="space-y-2.5">
        <p className="text-xs font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
          Data
        </p>
        <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 space-y-3">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full py-2.5 text-xs font-semibold bg-red-500 hover:bg-red-600 text-white rounded-xl flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset all data
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetData();
                  setConfirmReset(false);
                  setStatusMsg('All workspace data has been reset.');
                }}
                className="flex-1 py-2.5 text-xs font-semibold bg-red-600 text-white rounded-xl"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-4 py-2.5 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-xl"
              >
                Cancel
              </button>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            This permanently clears all tasks, sessions, subjects, notes, and history. Your theme preference is kept.
          </p>

          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleExport}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-lg hover:bg-slate-50 dark:hover:bg-[#192226] flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <label className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-lg hover:bg-slate-50 dark:hover:bg-[#192226] cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              Import JSON
              <input type="file" accept="application/json" className="hidden" onChange={handleImportFile} />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
}
