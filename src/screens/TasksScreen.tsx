import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Circle,
  Edit3,
  Flag,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { findNextFreeSlot, formatLocalDate } from '@/lib/stats';
import type { AppData, ScheduleSession, StudyTask } from '@/types';

interface TasksScreenProps {
  data: AppData;
  now: Date;
  onOpenNewTask: () => void;
  onEditTask: (task: StudyTask) => void;
  onToggleTask: (id: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onDeleteTask: (id: string) => void;
  onAddSession: (session: Omit<ScheduleSession, 'id'>) => void;
  onStartFocus: (opts: {
    subjectId: string;
    title: string;
    durationMinutes?: number;
    taskId?: string;
  }) => void;
}

type TaskTab = 'all' | 'pending' | 'completed';
type SortBy = 'due_date' | 'priority' | 'duration';

export function TasksScreen({
  data,
  now,
  onOpenNewTask,
  onEditTask,
  onToggleTask,
  onToggleSubtask,
  onDeleteTask,
  onAddSession,
  onStartFocus,
}: TasksScreenProps) {
  const [tab, setTab] = useState<TaskTab>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortBy>('due_date');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const todayStr = formatLocalDate(now);
  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects],
  );

  const pendingTotal = data.tasks.filter((t) => !t.completed).length;
  const completedTotal = data.tasks.filter((t) => t.completed).length;

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.tasks
      .filter((t) => {
        if (subjectFilter !== 'all' && t.subjectId !== subjectFilter) return false;
        if (q && !t.title.toLowerCase().includes(q) && !(t.notes || '').toLowerCase().includes(q)) {
          return false;
        }
        if (tab === 'pending') return !t.completed;
        if (tab === 'completed') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (sortBy === 'priority') {
          const rank = { high: 0, medium: 1, low: 2 };
          if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
        } else if (sortBy === 'duration') {
          if (a.estimatedMinutes !== b.estimatedMinutes) {
            return b.estimatedMinutes - a.estimatedMinutes;
          }
        }
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [data.tasks, subjectFilter, query, tab, sortBy]);

  const handleAutoSchedule = (task: StudyTask) => {
    const currentMins = now.getHours() * 60 + now.getMinutes();
    const slot = findNextFreeSlot(
      data.schedule,
      todayStr,
      Math.min(90, Math.max(25, task.estimatedMinutes)),
      currentMins + 5,
      23 * 60,
    );
    if (!slot) {
      setFeedback(`No free time remaining today for "${task.title}". Try scheduling for tomorrow.`);
      return;
    }
    onAddSession({
      title: task.title,
      subjectId: task.subjectId,
      date: todayStr,
      startTime: slot.startTime,
      endTime: slot.endTime,
      type: 'deep_work',
      linkedTaskId: task.id,
      completed: false,
    });
    setFeedback(`Scheduled "${task.title}" today at ${slot.startTime}–${slot.endTime}.`);
  };

  return (
    <div className="space-y-4">
      {/* Header matching screenshot */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tasks
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {pendingTotal} pending · {completedTotal} done
          </p>
        </div>
        <button
          onClick={onOpenNewTask}
          className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tasks..."
          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      {/* Filter Tabs matching screenshot */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', `All (${data.tasks.length})`],
            ['pending', `Pending (${pendingTotal})`],
            ['completed', `Completed (${completedTotal})`],
          ] as Array<[TaskTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
              tab === id
                ? 'bg-[#10B981] text-slate-950'
                : 'bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] text-slate-600 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Subject & Sort Dropdowns */}
      <div className="grid grid-cols-2 gap-3">
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          aria-label="Filter by subject"
          className="px-3.5 py-2.5 text-xs rounded-xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B]"
        >
          <option value="all">All subjects</option>
          {data.subjects.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {sub.code} — {sub.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          aria-label="Sort tasks"
          className="px-3.5 py-2.5 text-xs rounded-xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B]"
        >
          <option value="due_date">Sort: Due date</option>
          <option value="priority">Sort: Priority</option>
          <option value="duration">Sort: Duration</option>
        </select>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="font-medium underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Task Cards */}
      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-10 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No tasks match this filter.
            </p>
            <button
              onClick={onOpenNewTask}
              className="px-4 py-2 text-xs font-semibold bg-[#10B981] text-slate-950 rounded-xl"
            >
              Add Task
            </button>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const sub = subjectMap.get(task.subjectId);
            const isOverdue = !task.completed && task.dueDate < todayStr;
            const dueDisplay = task.dueDate === todayStr ? 'Today' : task.dueDate;

            return (
              <div
                key={task.id}
                className={`rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-4 flex items-start justify-between gap-3 transition-opacity ${
                  task.completed ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    onClick={() => onToggleTask(task.id)}
                    className="mt-0.5 shrink-0"
                    aria-label={`Toggle ${task.title}`}
                  >
                    {task.completed ? (
                      <CheckCircle2 className="w-6 h-6 text-[#10B981]" />
                    ) : (
                      <Circle className="w-6 h-6 text-slate-400 hover:text-[#10B981]" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <h3
                      className={`text-sm font-semibold text-slate-900 dark:text-white ${
                        task.completed ? 'line-through text-slate-400 dark:text-slate-400' : ''
                      }`}
                    >
                      {task.title}
                    </h3>

                    {task.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {task.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 text-xs pt-0.5">
                      <span
                        className={`font-mono tabular-nums ${
                          isOverdue
                            ? 'text-red-500 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {dueDisplay}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          task.priority === 'high'
                            ? 'text-red-500'
                            : task.priority === 'medium'
                              ? 'text-amber-500'
                              : 'text-slate-400'
                        }`}
                      >
                        <Flag className="w-3 h-3" />
                        {task.priority === 'high'
                          ? 'High'
                          : task.priority === 'medium'
                            ? 'Medium'
                            : 'Low'}
                      </span>
                      <span className="text-slate-400 font-mono tabular-nums">
                        {sub?.code || 'GEN'} · {task.estimatedMinutes}m
                      </span>
                    </div>

                    {task.subtasks.length > 0 && (
                      <div className="pt-2 space-y-1">
                        {task.subtasks.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onToggleSubtask(task.id, st.id)}
                            className="flex items-center gap-2 text-xs text-left text-slate-600 dark:text-slate-300"
                          >
                            {st.done ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                            ) : (
                              <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <span className={st.done ? 'line-through text-slate-500' : ''}>
                              {st.title}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!task.completed && (
                    <>
                      <button
                        onClick={() => handleAutoSchedule(task)}
                        className="p-2 text-slate-400 hover:text-[#10B981]"
                        title="Schedule today"
                        aria-label="Auto-schedule task"
                      >
                        <CalendarPlus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          onStartFocus({
                            subjectId: task.subjectId,
                            title: task.title,
                            durationMinutes: Math.min(60, task.estimatedMinutes),
                            taskId: task.id,
                          })
                        }
                        className="p-2 text-slate-400 hover:text-[#10B981]"
                        title="Start focus"
                        aria-label="Focus on task"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => onEditTask(task)}
                    className="p-2 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    aria-label="Edit task"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => onDeleteTask(task.id)}
                    className="p-2 text-slate-400 hover:text-red-500"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
