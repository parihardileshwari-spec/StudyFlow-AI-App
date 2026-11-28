import { useMemo, useState } from 'react';
import { AlertTriangle, Sparkles, X } from 'lucide-react';
import { findConflicts, findNextFreeSlot, formatLocalDate, timeToMinutes } from '@/lib/stats';
import type { ScheduleSession, SessionType, StudyTask, Subject } from '@/types';

interface SessionEditorProps {
  initialSession?: ScheduleSession | null;
  defaultDate?: string;
  subjects: Subject[];
  tasks: StudyTask[];
  existingSessions: ScheduleSession[];
  onSave: (session: Omit<ScheduleSession, 'id'>, existingId?: string) => void;
  onClose: () => void;
}

const SESSION_TYPES: Array<{ value: SessionType; label: string }> = [
  { value: 'deep_work', label: 'Deep Work' },
  { value: 'practice', label: 'Problem Practice' },
  { value: 'review', label: 'Active Review' },
  { value: 'exam_prep', label: 'Exam Prep' },
  { value: 'lecture', label: 'Lecture / Reading' },
];

export function SessionEditor({
  initialSession,
  defaultDate,
  subjects,
  tasks,
  existingSessions,
  onSave,
  onClose,
}: SessionEditorProps) {
  const [title, setTitle] = useState(initialSession?.title || '');
  const [subjectId, setSubjectId] = useState(
    initialSession?.subjectId || subjects[0]?.id || '',
  );
  const [date, setDate] = useState(initialSession?.date || defaultDate || formatLocalDate());
  const [startTime, setStartTime] = useState(initialSession?.startTime || '15:00');
  const [endTime, setEndTime] = useState(initialSession?.endTime || '16:00');
  const [type, setType] = useState<SessionType>(initialSession?.type || 'deep_work');
  const [linkedTaskId, setLinkedTaskId] = useState(initialSession?.linkedTaskId || '');
  const [notes, setNotes] = useState(initialSession?.notes || '');
  const [error, setError] = useState('');

  const conflicts = useMemo(
    () =>
      findConflicts(existingSessions, {
        id: initialSession?.id,
        date,
        startTime,
        endTime,
      }),
    [existingSessions, initialSession?.id, date, startTime, endTime],
  );

  const handleSnapFree = () => {
    const duration = Math.max(25, timeToMinutes(endTime) - timeToMinutes(startTime));
    const now = new Date();
    const minStart =
      date === formatLocalDate(now) ? now.getHours() * 60 + now.getMinutes() : 8 * 60;
    const slot = findNextFreeSlot(
      existingSessions.filter((s) => s.id !== initialSession?.id),
      date,
      duration,
      minStart,
      23 * 60,
    );
    if (slot) {
      setStartTime(slot.startTime);
      setEndTime(slot.endTime);
      setError('');
    } else {
      setError('No remaining free slot available on this date.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a session title.');
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setError('End time must be after start time.');
      return;
    }

    onSave(
      {
        title: title.trim(),
        subjectId,
        date,
        startTime,
        endTime,
        type,
        linkedTaskId: linkedTaskId || undefined,
        completed: initialSession?.completed || false,
        notes: notes.trim() || undefined,
        aiGenerated: initialSession?.aiGenerated,
      },
      initialSession?.id,
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E272B] flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {initialSession ? 'Edit Study Session' : 'Schedule Study Session'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Close session editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Session Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Organic Chemistry Mechanisms Sprint"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Subject
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              >
                {subjects.length === 0 && <option value="">General Study</option>}
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Session Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as SessionType)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              >
                {SESSION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Start Time
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                End Time
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
          </div>

          {conflicts.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Overlaps with {conflicts.map((c) => `"${c.title}" (${c.startTime}–${c.endTime})`).join(', ')}.
                </span>
              </div>
              <button
                type="button"
                onClick={handleSnapFree}
                className="px-2.5 py-1.5 text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-md whitespace-nowrap shrink-0 flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Snap Free
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Link Pending Task (Optional)
            </label>
            <select
              value={linkedTaskId}
              onChange={(e) => {
                const tid = e.target.value;
                setLinkedTaskId(tid);
                const found = tasks.find((t) => t.id === tid);
                if (found && !title.trim()) {
                  setTitle(found.title);
                  setSubjectId(found.subjectId);
                }
              }}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
            >
              <option value="">No linked task</option>
              {tasks
                .filter((t) => !t.completed)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.estimatedMinutes}m)
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Session Objective / Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Key chapters or problems to finish in this block..."
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-[#1E272B] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#182125] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-[#10B981] hover:bg-[#0E9F7E] rounded-xl"
            >
              {initialSession ? 'Save Changes' : 'Add to Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
