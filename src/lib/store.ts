import { useCallback, useEffect, useState } from 'react';
import { formatLocalDate } from '@/lib/stats';
import type {
  AIWorkspaceAction,
  AppData,
  ChatMessage,
  FocusSession,
  ScheduleSession,
  StudyDeck,
  StudyTask,
  Subject,
  UserSettings,
} from '@/types';

const STORAGE_KEY = 'studyflow_ai_workspace_v3';

function createInitialData(): AppData {
  return {
    onboarded: true,
    settings: {
      userName: 'Student',
      academicGoal: '',
      dailyGoalMinutes: 60,
      pomodoroMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
      theme: 'dark',
      soundEnabled: true,
      notificationsEnabled: false,
      preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00',
    },
    subjects: [],
    tasks: [],
    schedule: [],
    focusSessions: [],
    achievements: [],
    decks: [],
    chatHistory: [],
  };
}

function loadStoredData(): AppData {
  if (typeof window === 'undefined') return createInitialData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const fallback = createInitialData();
    return {
      ...fallback,
      ...parsed,
      settings: { ...fallback.settings, ...(parsed.settings || {}) },
      subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      schedule: Array.isArray(parsed.schedule) ? parsed.schedule : [],
      focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      decks: Array.isArray(parsed.decks) ? parsed.decks : [],
      chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory : [],
    };
  } catch {
    return createInitialData();
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useAppData() {
  const [data, setData] = useState<AppData>(() => loadStoredData());

  // Sync theme to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (data.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [data.settings.theme]);

  // Persist to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }, [data]);

  // Cross-tab real-time sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setData(JSON.parse(e.newValue) as AppData);
        } catch {
          // Ignore malformed JSON
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const completeOnboarding = useCallback(
    (payload: {
      userName: string;
      academicGoal: string;
      dailyGoalMinutes: number;
      subjects?: Subject[];
    }) => {
      setData((prev) => ({
        ...prev,
        onboarded: true,
        settings: {
          ...prev.settings,
          userName: payload.userName.trim() || prev.settings.userName,
          academicGoal: payload.academicGoal.trim() || prev.settings.academicGoal,
          dailyGoalMinutes: payload.dailyGoalMinutes || prev.settings.dailyGoalMinutes,
        },
        subjects: payload.subjects && payload.subjects.length > 0 ? payload.subjects : prev.subjects,
      }));
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const toggleTheme = useCallback(() => {
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  }, []);

  // Subjects
  const addSubject = useCallback((subject: Omit<Subject, 'id'>) => {
    const created: Subject = { ...subject, id: uid('sub') };
    setData((prev) => ({ ...prev, subjects: [...prev.subjects, created] }));
    return created;
  }, []);

  const updateSubject = useCallback((id: string, patch: Partial<Subject>) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const deleteSubject = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== id),
    }));
  }, []);

  // Tasks
  const addTask = useCallback((task: Omit<StudyTask, 'id' | 'createdAt'>) => {
    const created: StudyTask = {
      ...task,
      id: uid('task'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, tasks: [created, ...prev.tasks] }));
    return created;
  }, []);

  const updateTask = useCallback((id: string, patch: Partial<StudyTask>) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }, []);

  const toggleTask = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? new Date().toISOString() : undefined,
            }
          : t,
      ),
    }));
  }, []);

  const toggleSubtask = useCallback((taskId: string, subtaskId: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((st) =>
                st.id === subtaskId ? { ...st, done: !st.done } : st,
              ),
            }
          : t,
      ),
    }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  }, []);

  // Schedule Sessions
  const addSession = useCallback((session: Omit<ScheduleSession, 'id'>) => {
    const created: ScheduleSession = { ...session, id: uid('sch') };
    setData((prev) => ({ ...prev, schedule: [...prev.schedule, created] }));
    return created;
  }, []);

  const updateSession = useCallback((id: string, patch: Partial<ScheduleSession>) => {
    setData((prev) => ({
      ...prev,
      schedule: prev.schedule.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const toggleSessionComplete = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      schedule: prev.schedule.map((s) =>
        s.id === id ? { ...s, completed: !s.completed } : s,
      ),
    }));
  }, []);

  const deleteSession = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      schedule: prev.schedule.filter((s) => s.id !== id),
    }));
  }, []);

  const replaceDaySchedule = useCallback(
    (date: string, newSessions: Array<Omit<ScheduleSession, 'id'>>, preserveCompleted = true) => {
      setData((prev) => {
        const kept = prev.schedule.filter((s) => {
          if (s.date !== date) return true;
          return preserveCompleted && s.completed;
        });
        const stamped = newSessions.map((s) => ({ ...s, id: uid('sch'), aiGenerated: true }));
        return { ...prev, schedule: [...kept, ...stamped] };
      });
    },
    [],
  );

  // Focus Sessions
  const logFocusSession = useCallback((session: Omit<FocusSession, 'id'>) => {
    const created: FocusSession = { ...session, id: uid('foc') };
    setData((prev) => {
      const nextSchedule = session.scheduleSessionId
        ? prev.schedule.map((s) =>
            s.id === session.scheduleSessionId ? { ...s, completed: true } : s,
          )
        : prev.schedule;
      return {
        ...prev,
        focusSessions: [created, ...prev.focusSessions],
        schedule: nextSchedule,
      };
    });
    return created;
  }, []);

  // Achievements
  const unlockAchievement = useCallback((id: string) => {
    setData((prev) =>
      prev.achievements.includes(id)
        ? prev
        : { ...prev, achievements: [...prev.achievements, id] },
    );
  }, []);

  // Study Decks
  const addDeck = useCallback((deck: Omit<StudyDeck, 'id' | 'createdAt'>) => {
    const created: StudyDeck = {
      ...deck,
      id: uid('deck'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({ ...prev, decks: [created, ...prev.decks] }));
    return created;
  }, []);

  const toggleCardMastered = useCallback((deckId: string, cardId: string) => {
    setData((prev) => ({
      ...prev,
      decks: prev.decks.map((d) =>
        d.id === deckId
          ? {
              ...d,
              flashcards: d.flashcards.map((c) =>
                c.id === cardId ? { ...c, mastered: !c.mastered } : c,
              ),
            }
          : d,
      ),
    }));
  }, []);

  const deleteDeck = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      decks: prev.decks.filter((d) => d.id !== id),
    }));
  }, []);

  // Chat
  const appendMessage = useCallback((msg: ChatMessage) => {
    setData((prev) => ({
      ...prev,
      chatHistory: [...prev.chatHistory, msg],
      lastInteractionId: msg.interactionId ?? prev.lastInteractionId,
    }));
  }, []);

  const updateMessage = useCallback((id: string, patch: Partial<ChatMessage>) => {
    setData((prev) => ({
      ...prev,
      chatHistory: prev.chatHistory.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      lastInteractionId: patch.interactionId ?? prev.lastInteractionId,
    }));
  }, []);

  const clearChat = useCallback(() => {
    setData((prev) => ({ ...prev, chatHistory: [], lastInteractionId: undefined }));
  }, []);

  // Apply AI Workspace Actions returned by Gemini Function Calling
  const applyAIAction = useCallback((action: AIWorkspaceAction) => {
    setData((prev) => {
      const findSubjectId = (subjectName?: unknown) => {
        if (typeof subjectName !== 'string' || !subjectName.trim()) {
          return prev.subjects[0]?.id || '';
        }
        const q = subjectName.toLowerCase();
        const found = prev.subjects.find(
          (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q),
        );
        return found?.id || prev.subjects[0]?.id || '';
      };

      if (action.type === 'create_task') {
        const p = action.payload;
        const subtaskTitles = Array.isArray(p.subtasks) ? p.subtasks : [];
        const newTask: StudyTask = {
          id: uid('task'),
          title: String(p.title || 'AI Study Task'),
          subjectId: findSubjectId(p.subjectName),
          priority:
            p.priority === 'high' || p.priority === 'low' || p.priority === 'medium'
              ? p.priority
              : 'medium',
          dueDate: typeof p.dueDate === 'string' && p.dueDate ? p.dueDate : formatLocalDate(),
          dueTime: typeof p.dueTime === 'string' ? p.dueTime : undefined,
          estimatedMinutes: Number(p.estimatedMinutes) > 0 ? Number(p.estimatedMinutes) : 45,
          completed: false,
          notes: typeof p.notes === 'string' ? p.notes : undefined,
          subtasks: subtaskTitles.map((st) => ({
            id: uid('st'),
            title: String(st),
            done: false,
          })),
          createdAt: new Date().toISOString(),
        };
        return { ...prev, tasks: [newTask, ...prev.tasks] };
      }

      if (action.type === 'schedule_session') {
        const p = action.payload;
        const newSession: ScheduleSession = {
          id: uid('sch'),
          title: String(p.title || 'AI Study Block'),
          subjectId: findSubjectId(p.subjectName),
          date: typeof p.date === 'string' && p.date ? p.date : formatLocalDate(),
          startTime: typeof p.startTime === 'string' ? p.startTime : '15:00',
          endTime: typeof p.endTime === 'string' ? p.endTime : '16:00',
          type:
            p.type === 'deep_work' ||
            p.type === 'lecture' ||
            p.type === 'practice' ||
            p.type === 'review' ||
            p.type === 'exam_prep'
              ? p.type
              : 'deep_work',
          completed: false,
          notes: typeof p.notes === 'string' ? p.notes : undefined,
          aiGenerated: true,
        };
        return { ...prev, schedule: [...prev.schedule, newSession] };
      }

      if (action.type === 'complete_task') {
        const q = String(action.payload.taskTitleOrId || '').toLowerCase();
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === q || t.title.toLowerCase().includes(q)
              ? { ...t, completed: true, completedAt: new Date().toISOString() }
              : t,
          ),
        };
      }

      return prev;
    });
  }, []);

  const importData = useCallback((rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson) as AppData;
      if (!parsed || !Array.isArray(parsed.subjects) || !Array.isArray(parsed.tasks)) {
        return false;
      }
      setData(parsed);
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetData = useCallback(() => {
    const fresh = createInitialData();
    fresh.onboarded = true;
    setData(fresh);
  }, []);

  return {
    data,
    completeOnboarding,
    updateSettings,
    toggleTheme,
    addSubject,
    updateSubject,
    deleteSubject,
    addTask,
    updateTask,
    toggleTask,
    toggleSubtask,
    deleteTask,
    addSession,
    updateSession,
    toggleSessionComplete,
    deleteSession,
    replaceDaySchedule,
    logFocusSession,
    unlockAchievement,
    addDeck,
    toggleCardMastered,
    deleteDeck,
    appendMessage,
    updateMessage,
    clearChat,
    applyAIAction,
    importData,
    resetData,
  };
}
