import type { AIWorkspaceAction, AppData, Citation, ScheduleSession } from '@/types';
import { formatLocalDate } from '@/lib/stats';

export function buildWorkspaceContext(data: AppData, now: Date = new Date()) {
  const today = formatLocalDate(now);
  const subjectMap = new Map(data.subjects.map((s) => [s.id, s.name]));

  return {
    userName: data.settings.userName,
    localDate: today,
    localTime: now.toTimeString().slice(0, 5),
    subjects: data.subjects.map((s) => ({
      name: s.name,
      code: s.code,
      examDate: s.examDate,
    })),
    pendingTasks: data.tasks
      .filter((t) => !t.completed)
      .slice(0, 12)
      .map((t) => ({
        id: t.id,
        title: t.title,
        subject: subjectMap.get(t.subjectId) || 'General',
        priority: t.priority,
        dueDate: t.dueDate,
        estimatedMinutes: t.estimatedMinutes,
      })),
    todaySchedule: data.schedule
      .filter((s) => s.date === today)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .map((s) => ({
        title: s.title,
        subject: subjectMap.get(s.subjectId) || 'General',
        startTime: s.startTime,
        endTime: s.endTime,
        completed: s.completed,
      })),
  };
}

export async function streamStudyChat(params: {
  message: string;
  imageBase64?: string;
  imageMimeType?: string;
  previousInteractionId?: string;
  chatHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  useSearch?: boolean;
  workspaceContext: ReturnType<typeof buildWorkspaceContext>;
  onDelta: (text: string) => void;
  onToolStatus?: (status: string) => void;
  onActions?: (actions: AIWorkspaceAction[]) => void;
  onCitations?: (citations: Citation[]) => void;
  onDone?: (interactionId?: string) => void;
}) {
  const res = await fetch('/api/ai/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      imageBase64: params.imageBase64,
      imageMimeType: params.imageMimeType,
      previousInteractionId: params.previousInteractionId,
      chatHistory: params.chatHistory,
      useSearch: params.useSearch,
      workspaceContext: params.workspaceContext,
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text();
    throw new Error(errText || 'Unable to reach StudyFlow AI stream.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() || '';

    for (const chunk of lines) {
      const dataLine = chunk
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!dataLine) continue;

      const parsed = JSON.parse(dataLine.slice(6)) as {
        type: string;
        text?: string;
        status?: string;
        actions?: AIWorkspaceAction[];
        citations?: Citation[];
        interactionId?: string;
        message?: string;
      };

      if (parsed.type === 'delta' && parsed.text) {
        params.onDelta(parsed.text);
      } else if (parsed.type === 'tool_status' && parsed.status) {
        params.onToolStatus?.(parsed.status);
      } else if (parsed.type === 'actions' && parsed.actions) {
        params.onActions?.(parsed.actions);
      } else if (parsed.type === 'citations' && parsed.citations) {
        params.onCitations?.(parsed.citations);
      } else if (parsed.type === 'error') {
        throw new Error(parsed.message || 'Gemini AI error');
      } else if (parsed.type === 'done') {
        params.onDone?.(parsed.interactionId);
      }
    }
  }
}

export async function generateAISchedule(params: {
  date: string;
  currentTime: string;
  preferredStart: string;
  preferredEnd: string;
  focusGoal?: string;
  data: AppData;
}): Promise<{
  strategySummary: string;
  sessions: Array<Omit<ScheduleSession, 'id'>>;
}> {
  const lockedSessions = params.data.schedule
    .filter((s) => s.date === params.date && s.completed)
    .map((s) => ({ title: s.title, startTime: s.startTime, endTime: s.endTime }));

  const res = await fetch('/api/ai/generate-schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date: params.date,
      currentTime: params.currentTime,
      preferredStart: params.preferredStart,
      preferredEnd: params.preferredEnd,
      focusGoal: params.focusGoal,
      subjects: params.data.subjects.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        examDate: s.examDate,
      })),
      pendingTasks: params.data.tasks
        .filter((t) => !t.completed)
        .map((t) => ({
          id: t.id,
          title: t.title,
          subjectId: t.subjectId,
          priority: t.priority,
          dueDate: t.dueDate,
          estimatedMinutes: t.estimatedMinutes,
        })),
      lockedSessions,
    }),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error || 'Failed to generate AI schedule');
  }

  const validSubjectIds = new Set(params.data.subjects.map((s) => s.id));
  const fallbackSubjectId = params.data.subjects[0]?.id || '';

  return {
    strategySummary: body.strategySummary || 'Optimized schedule ready.',
    sessions: (body.sessions || []).map(
      (s: {
        title: string;
        subjectId: string;
        startTime: string;
        endTime: string;
        type: ScheduleSession['type'];
        linkedTaskId?: string;
        notes?: string;
      }) => ({
        title: s.title,
        subjectId: validSubjectIds.has(s.subjectId) ? s.subjectId : fallbackSubjectId,
        date: params.date,
        startTime: s.startTime,
        endTime: s.endTime,
        type: s.type || 'deep_work',
        linkedTaskId: s.linkedTaskId || undefined,
        completed: false,
        notes: s.notes,
        aiGenerated: true,
      }),
    ),
  };
}

export async function breakdownTaskWithAI(params: {
  goalText: string;
  imageBase64?: string;
  imageMimeType?: string;
  data: AppData;
  defaultDueDate: string;
}): Promise<{
  title: string;
  subjectId: string;
  priority: 'high' | 'medium' | 'low';
  dueDate: string;
  estimatedMinutes: number;
  notes?: string;
  subtasks: string[];
}> {
  const res = await fetch('/api/ai/breakdown-task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goalText: params.goalText,
      imageBase64: params.imageBase64,
      imageMimeType: params.imageMimeType,
      subjects: params.data.subjects.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
      })),
      defaultDueDate: params.defaultDueDate,
    }),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error || 'Failed to break down task with AI');
  }
  return body;
}

export async function generateStudyKitWithAI(params: {
  topicOrNotes: string;
  imageBase64?: string;
  imageMimeType?: string;
  subjectName: string;
}): Promise<{
  title: string;
  flashcards: Array<{ front: string; back: string }>;
  quiz: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}> {
  const res = await fetch('/api/ai/study-kit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error || 'Failed to generate study deck');
  }
  return body;
}

export async function prioritizeTasksWithAI(params: {
  data: AppData;
  now?: Date;
}): Promise<{
  summary: string;
  ranked: Array<{ taskId: string; recommendedPriority: 'high' | 'medium' | 'low'; reason: string }>;
}> {
  const now = params.now || new Date();
  const res = await fetch('/api/ai/prioritize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      localDate: formatLocalDate(now),
      localTime: now.toTimeString().slice(0, 5),
      subjects: params.data.subjects.map((s) => ({
        id: s.id,
        name: s.name,
        examDate: s.examDate,
      })),
      pendingTasks: params.data.tasks
        .filter((t) => !t.completed)
        .map((t) => ({
          id: t.id,
          title: t.title,
          subjectId: t.subjectId,
          priority: t.priority,
          dueDate: t.dueDate,
          estimatedMinutes: t.estimatedMinutes,
        })),
    }),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(body.error || 'Failed to prioritize tasks');
  }
  return body;
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; preview: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const [prefix, base64] = result.split(',');
      const mimeMatch = prefix?.match(/data:(.*?);base64/);
      resolve({
        base64: base64 || '',
        mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
        preview: result,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}
