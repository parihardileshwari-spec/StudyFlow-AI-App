import { useState } from 'react';
import { ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { breakdownTaskWithAI, fileToBase64 } from '@/lib/ai';
import { formatLocalDate } from '@/lib/stats';
import { uid } from '@/lib/store';
import type { AppData, StudyTask, SubTask, TaskPriority } from '@/types';

interface TaskEditorProps {
  initialTask?: StudyTask | null;
  appData: AppData;
  onSave: (task: Omit<StudyTask, 'id' | 'createdAt'>, existingId?: string) => void;
  onClose: () => void;
}

export function TaskEditor({ initialTask, appData, onSave, onClose }: TaskEditorProps) {
  const [title, setTitle] = useState(initialTask?.title || '');
  const [subjectId, setSubjectId] = useState(
    initialTask?.subjectId || appData.subjects[0]?.id || '',
  );
  const [priority, setPriority] = useState<TaskPriority>(initialTask?.priority || 'medium');
  const [dueDate, setDueDate] = useState(initialTask?.dueDate || formatLocalDate());
  const [dueTime, setDueTime] = useState(initialTask?.dueTime || '');
  const [estimatedMinutes, setEstimatedMinutes] = useState(initialTask?.estimatedMinutes || 45);
  const [notes, setNotes] = useState(initialTask?.notes || '');
  const [subtasks, setSubtasks] = useState<SubTask[]>(initialTask?.subtasks || []);
  const [newSubtask, setNewSubtask] = useState('');

  // AI Breakdown state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiImage, setAiImage] = useState<{ base64: string; mimeType: string; name: string } | null>(
    null,
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState('');

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const encoded = await fileToBase64(file);
      setAiImage({ base64: encoded.base64, mimeType: encoded.mimeType, name: file.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read image.');
    }
  };

  const handleAIBreakdown = async () => {
    if (!aiPrompt.trim() && !aiImage) {
      setError('Enter an assignment description or attach a syllabus/notes photo for AI breakdown.');
      return;
    }
    setError('');
    setAiLoading(true);
    try {
      const result = await breakdownTaskWithAI({
        goalText: aiPrompt,
        imageBase64: aiImage?.base64,
        imageMimeType: aiImage?.mimeType,
        data: appData,
        defaultDueDate: dueDate,
      });
      setTitle(result.title || title);
      if (result.subjectId && appData.subjects.some((s) => s.id === result.subjectId)) {
        setSubjectId(result.subjectId);
      }
      setPriority(result.priority || 'medium');
      setDueDate(result.dueDate || dueDate);
      setEstimatedMinutes(result.estimatedMinutes || 45);
      if (result.notes) setNotes(result.notes);
      if (Array.isArray(result.subtasks)) {
        setSubtasks(result.subtasks.map((st) => ({ id: uid('st'), title: st, done: false })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI breakdown failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const addSubtaskItem = () => {
    if (!newSubtask.trim()) return;
    setSubtasks((prev) => [...prev, { id: uid('st'), title: newSubtask.trim(), done: false }]);
    setNewSubtask('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a task title.');
      return;
    }
    onSave(
      {
        title: title.trim(),
        subjectId,
        priority,
        dueDate,
        dueTime: dueTime || undefined,
        estimatedMinutes: Math.max(5, Number(estimatedMinutes) || 30),
        completed: initialTask?.completed || false,
        completedAt: initialTask?.completedAt,
        notes: notes.trim() || undefined,
        subtasks,
      },
      initialTask?.id,
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#1E272B] flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {initialTask ? 'Edit Task' : 'New Study Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Close task editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl">
              {error}
            </div>
          )}

          {/* Multimodal AI Task Breakdown */}
          {!initialTask && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                  AI Task Breakdown (Prompt or Syllabus Photo)
                </span>
                {aiImage && (
                  <span className="text-[11px] text-emerald-600 dark:text-[#14B8A6] truncate max-w-[180px]">
                    {aiImage.name}
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Prepare chapters 3-5 calculus midterm by Friday"
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                />
                <label className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-lg hover:bg-slate-100 dark:hover:bg-[#182125] cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Photo
                  <input type="file" accept="image/*" className="hidden" onChange={handleImagePick} />
                </label>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleAIBreakdown}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] disabled:opacity-60 text-slate-950 rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Generate
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Task Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Complete Problem Set 4 & Proof Review"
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
                {appData.subjects.length === 0 && <option value="">General Study</option>}
                {appData.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Due Date
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Due Time (Optional)
              </label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Est. Minutes
              </label>
              <input
                type="number"
                min={5}
                max={480}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Subtasks ({subtasks.length})
            </label>
            <div className="space-y-1.5 mb-2">
              {subtasks.map((st, idx) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <span className="truncate">
                    {idx + 1}. {st.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                    className="text-slate-400 hover:text-red-600 p-1"
                    aria-label="Delete subtask"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSubtaskItem();
                  }
                }}
                placeholder="Add step..."
                className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
              />
              <button
                type="button"
                onClick={addSubtaskItem}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Step
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Formulas, textbook pages, or grading criteria..."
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
              {initialTask ? 'Save Task' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
