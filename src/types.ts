export type ScreenName =
  | 'home'
  | 'schedule'
  | 'tasks'
  | 'focus'
  | 'assistant'
  | 'progress'
  | 'settings';

export type TaskPriority = 'high' | 'medium' | 'low';
export type SessionType = 'deep_work' | 'lecture' | 'practice' | 'review' | 'exam_prep';

export interface Subject {
  id: string;
  name: string;
  code: string;
  color: string; // Hex color for subtle indicator
  targetHoursPerWeek: number;
  examDate?: string; // YYYY-MM-DD
}

export interface SubTask {
  id: string;
  title: string;
  done: boolean;
}

export interface StudyTask {
  id: string;
  title: string;
  subjectId: string;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  estimatedMinutes: number;
  completed: boolean;
  completedAt?: string; // ISO
  notes?: string;
  subtasks: SubTask[];
  createdAt: string;
}

export interface ScheduleSession {
  id: string;
  title: string;
  subjectId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  type: SessionType;
  linkedTaskId?: string;
  completed: boolean;
  notes?: string;
  aiGenerated?: boolean;
}

export interface FocusSession {
  id: string;
  subjectId: string;
  taskId?: string;
  scheduleSessionId?: string;
  title: string;
  durationMinutes: number;
  startedAt: string; // ISO
  endedAt: string; // ISO
  notes?: string;
  mode: 'pomodoro' | 'deep_work' | 'sprint' | 'custom';
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  requirementLabel: string;
  unlockedAt?: string;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  mastered: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyDeck {
  id: string;
  title: string;
  subjectId: string;
  createdAt: string;
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
}

export interface Citation {
  title: string;
  url: string;
}

export interface AIWorkspaceAction {
  type: 'create_task' | 'schedule_session' | 'complete_task' | 'start_focus';
  summary: string;
  payload: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  imagePreview?: string;
  citations?: Citation[];
  actions?: AIWorkspaceAction[];
  thoughts?: string;
  interactionId?: string;
}

export interface UserSettings {
  userName: string;
  academicGoal: string;
  dailyGoalMinutes: number;
  pomodoroMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  theme: 'light' | 'dark';
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  preferredStudyStart: string; // HH:mm e.g. 08:00
  preferredStudyEnd: string; // HH:mm e.g. 22:00
}

export interface AppData {
  onboarded: boolean;
  settings: UserSettings;
  subjects: Subject[];
  tasks: StudyTask[];
  schedule: ScheduleSession[];
  focusSessions: FocusSession[];
  achievements: string[]; // unlocked achievement IDs
  decks: StudyDeck[];
  chatHistory: ChatMessage[];
  lastInteractionId?: string;
}
