import { useCallback, useEffect, useState } from 'react';
import { Download, Moon, Plus, Sun, X } from 'lucide-react';
import { BottomNav } from '@/components/BottomNav';
import { Sidebar } from '@/components/Sidebar';
import { Welcome } from '@/components/Welcome';
import { audioEngine } from '@/lib/audio';
import { checkAchievements, formatLocalDate } from '@/lib/stats';
import { useAppData } from '@/lib/store';
import { usePWAInstall } from '@/lib/usePWAInstall';
import { AssistantScreen } from '@/screens/AssistantScreen';
import { FocusTimer, type ActiveTimerState } from '@/screens/FocusTimer';
import { HomeScreen } from '@/screens/HomeScreen';
import { ProgressScreen } from '@/screens/ProgressScreen';
import { ScheduleScreen } from '@/screens/ScheduleScreen';
import { SessionEditor } from '@/screens/SessionEditor';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { TaskEditor } from '@/screens/TaskEditor';
import { TasksScreen } from '@/screens/TasksScreen';
import type { ScheduleSession, ScreenName, StudyTask } from '@/types';

const SCREEN_TITLES: Record<ScreenName, string> = {
  home: 'Home',
  schedule: 'Schedule',
  tasks: 'Tasks',
  focus: 'Focus Timer',
  assistant: 'AI Assistant',
  progress: 'Progress',
  settings: 'Settings',
};

export default function App() {
  // Remove the static HTML boot screen only after React has mounted the app.
  useEffect(() => {
    const bootScreen = document.getElementById('studyflow-boot-screen');
    if (!bootScreen) return;
    bootScreen.classList.add('is-hidden');
    const timeout = window.setTimeout(() => bootScreen.remove(), 400);
    return () => window.clearTimeout(timeout);
  }, []);

  const api = useAppData();
  const [screen, setScreen] = useState<ScreenName>('home');
  const [now, setNow] = useState<Date>(() => new Date());

  const { canInstall, promptInstall } = usePWAInstall();
  const [installDismissed, setInstallDismissed] = useState(false);

  // Modals
  const [editingTask, setEditingTask] = useState<StudyTask | null | undefined>(undefined);
  const [editingSession, setEditingSession] = useState<{
    session: ScheduleSession | null;
    defaultDate?: string;
  } | null>(null);

  // Global Drift-Free Focus Timer State
  const [timer, setTimer] = useState<ActiveTimerState>(() => ({
    running: false,
    phase: 'focus',
    mode: 'pomodoro',
    durationMinutes: api.data.settings.pomodoroMinutes || 25,
    remainingSeconds: (api.data.settings.pomodoroMinutes || 25) * 60,
    targetEndMs: null,
    startedAtIso: null,
    subjectId: api.data.subjects[0]?.id || '',
    title: 'Deep Focus Session',
    notes: '',
  }));

  // Real-time 1-second clock tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-unlock achievements whenever workspace state changes
  useEffect(() => {
    const newly = checkAchievements(api.data);
    newly.forEach((id) => api.unlockAchievement(id));
  }, [api.data.focusSessions, api.data.tasks, api.data.subjects, api.data.decks, api.data.achievements]);

  const finalizeFocusSession = useCallback(
    (snapshot: ActiveTimerState, actualMinutes: number) => {
      if (snapshot.phase === 'focus' && actualMinutes >= 1) {
        api.logFocusSession({
          subjectId: snapshot.subjectId || api.data.subjects[0]?.id || '',
          taskId: snapshot.taskId,
          scheduleSessionId: snapshot.scheduleSessionId,
          title: snapshot.title || 'Focus Session',
          durationMinutes: actualMinutes,
          startedAt: snapshot.startedAtIso || new Date().toISOString(),
          endedAt: new Date().toISOString(),
          notes: snapshot.notes.trim() || undefined,
          mode: snapshot.mode,
        });
      }

      audioEngine.playChime('complete', api.data.settings.soundEnabled);

      if (
        api.data.settings.notificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        new Notification(
          snapshot.phase === 'focus' ? 'Focus session complete' : 'Break complete',
          {
            body:
              snapshot.phase === 'focus'
                ? `Logged ${actualMinutes}m for "${snapshot.title}".`
                : 'Ready for your next deep-work sprint.',
          },
        );
      }
    },
    [api],
  );

  // Precision Date.now() delta timer loop
  useEffect(() => {
    if (!timer.running || !timer.targetEndMs) return;

    const tick = window.setInterval(() => {
      const diffSec = Math.max(0, Math.ceil((timer.targetEndMs! - Date.now()) / 1000));
      if (diffSec <= 0) {
        setTimer((prev) => {
          finalizeFocusSession(prev, prev.durationMinutes);
          const nextPhase = prev.phase === 'focus' ? 'break' : 'focus';
          const nextMins =
            nextPhase === 'break'
              ? api.data.settings.breakMinutes || 5
              : api.data.settings.pomodoroMinutes || 25;
          return {
            ...prev,
            running: false,
            phase: nextPhase,
            durationMinutes: nextMins,
            remainingSeconds: nextMins * 60,
            targetEndMs: null,
            startedAtIso: null,
          };
        });
      } else {
        setTimer((prev) =>
          prev.remainingSeconds === diffSec ? prev : { ...prev, remainingSeconds: diffSec },
        );
      }
    }, 250);

    return () => window.clearInterval(tick);
  }, [timer.running, timer.targetEndMs, finalizeFocusSession, api.data.settings]);

  const handleToggleTimerRun = () => {
    setTimer((prev) => {
      if (prev.running) {
        return { ...prev, running: false, targetEndMs: null };
      }
      audioEngine.playChime('start', api.data.settings.soundEnabled);
      return {
        ...prev,
        running: true,
        targetEndMs: Date.now() + prev.remainingSeconds * 1000,
        startedAtIso: prev.startedAtIso || new Date().toISOString(),
      };
    });
  };

  const handleResetTimer = () => {
    setTimer((prev) => ({
      ...prev,
      running: false,
      targetEndMs: null,
      startedAtIso: null,
      remainingSeconds: prev.durationMinutes * 60,
    }));
  };

  const handleCompleteTimerEarly = () => {
    setTimer((prev) => {
      const elapsedMins = Math.max(
        1,
        Math.round((prev.durationMinutes * 60 - prev.remainingSeconds) / 60),
      );
      finalizeFocusSession(prev, elapsedMins);
      return {
        ...prev,
        running: false,
        targetEndMs: null,
        startedAtIso: null,
        remainingSeconds: prev.durationMinutes * 60,
      };
    });
  };

  const launchFocus = (opts: {
    subjectId: string;
    title: string;
    durationMinutes?: number;
    taskId?: string;
    scheduleSessionId?: string;
  }) => {
    const mins = Math.max(5, opts.durationMinutes || api.data.settings.pomodoroMinutes || 25);
    audioEngine.playChime('start', api.data.settings.soundEnabled);
    setTimer({
      running: true,
      phase: 'focus',
      mode: mins === 25 ? 'pomodoro' : mins === 50 ? 'deep_work' : mins === 90 ? 'sprint' : 'custom',
      durationMinutes: mins,
      remainingSeconds: mins * 60,
      targetEndMs: Date.now() + mins * 60 * 1000,
      startedAtIso: new Date().toISOString(),
      subjectId: opts.subjectId || api.data.subjects[0]?.id || '',
      taskId: opts.taskId,
      scheduleSessionId: opts.scheduleSessionId,
      title: opts.title,
      notes: '',
    });
    setScreen('focus');
  };

  if (!api.data.onboarded) {
    return (
      <Welcome
        initialUserName={api.data.settings.userName}
        initialGoal={api.data.settings.academicGoal}
        initialDailyMinutes={api.data.settings.dailyGoalMinutes}
        initialSubjects={api.data.subjects}
        onContinue={api.completeOnboarding}
      />
    );
  }

  const pendingTasksCount = api.data.tasks.filter((t) => !t.completed).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0A0D0E] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeScreen={screen}
        onNavigate={setScreen}
        userName={api.data.settings.userName}
        pendingCount={pendingTasksCount}
        timerRunning={timer.running}
      />

      <div className="md:pl-64 flex flex-col min-h-screen pb-20 md:pb-0">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/90 dark:bg-[#0A0D0E]/90 backdrop-blur border-b border-slate-200 dark:border-[#1E272B] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="md:hidden font-display text-base font-bold tracking-tight whitespace-nowrap shrink-0">
              StudyFlow AI
            </span>
            <h1 className="hidden md:block text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {SCREEN_TITLES[screen]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>

            {canInstall && !installDismissed && (
              <div className="hidden sm:flex items-center gap-1 border border-slate-200 dark:border-[#1E272B] rounded-lg px-2 py-1 text-xs">
                <button
                  onClick={() => void promptInstall()}
                  className="flex items-center gap-1 font-medium text-[#10B981] whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Install
                </button>
                <button
                  onClick={() => setInstallDismissed(true)}
                  className="text-slate-400 hover:text-slate-600"
                  aria-label="Dismiss install prompt"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              onClick={api.toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-[#1E272B] hover:bg-slate-100 dark:hover:bg-[#131A1D] text-slate-600 dark:text-slate-300"
              aria-label="Toggle color theme"
            >
              {api.data.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              onClick={() => setEditingTask(null)}
              className="hidden sm:flex px-3.5 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Task
            </button>
          </div>
        </header>

        {/* Active Timer Mini-Bar when running on other tabs */}
        {timer.running && screen !== 'focus' && (
          <div className="bg-[#0F7A63] text-white px-4 sm:px-8 py-2 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono tabular-nums font-semibold">
                {String(Math.floor(timer.remainingSeconds / 60)).padStart(2, '0')}:
                {String(timer.remainingSeconds % 60).padStart(2, '0')}
              </span>
              <span className="truncate">{timer.title}</span>
            </div>
            <button
              onClick={() => setScreen('focus')}
              className="font-semibold underline whitespace-nowrap shrink-0"
            >
              Open Focus Timer
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-5 max-w-6xl w-full mx-auto">
          {screen === 'home' && (
            <HomeScreen
              data={api.data}
              now={now}
              activeTimer={timer}
              onNavigate={setScreen}
              onStartFocus={launchFocus}
              onToggleTask={api.toggleTask}
              onOpenNewTask={() => setEditingTask(null)}
              onOpenNewSession={() =>
                setEditingSession({ session: null, defaultDate: formatLocalDate(now) })
              }
            />
          )}

          {screen === 'schedule' && (
            <ScheduleScreen
              data={api.data}
              now={now}
              onAddSessionModal={(date) => setEditingSession({ session: null, defaultDate: date })}
              onEditSessionModal={(session) => setEditingSession({ session })}
              onToggleComplete={api.toggleSessionComplete}
              onUpdateSession={api.updateSession}
              onDeleteSession={api.deleteSession}
              onReplaceDaySchedule={api.replaceDaySchedule}
              onStartFocus={launchFocus}
            />
          )}

          {screen === 'tasks' && (
            <TasksScreen
              data={api.data}
              now={now}
              onOpenNewTask={() => setEditingTask(null)}
              onEditTask={(task) => setEditingTask(task)}
              onToggleTask={api.toggleTask}
              onToggleSubtask={api.toggleSubtask}
              onDeleteTask={api.deleteTask}
              onAddSession={api.addSession}
              onStartFocus={launchFocus}
            />
          )}

          {screen === 'focus' && (
            <FocusTimer
              data={api.data}
              timer={timer}
              onUpdateTimer={setTimer}
              onToggleRun={handleToggleTimerRun}
              onReset={handleResetTimer}
              onCompleteEarly={handleCompleteTimerEarly}
            />
          )}

          {screen === 'assistant' && (
            <AssistantScreen
              data={api.data}
              now={now}
              onAppendMessage={api.appendMessage}
              onUpdateMessage={api.updateMessage}
              onClearChat={api.clearChat}
              onApplyAIAction={api.applyAIAction}
              onReplaceDaySchedule={api.replaceDaySchedule}
              onUpdateTaskPriority={(id, priority) => api.updateTask(id, { priority })}
              onStartFocus={launchFocus}
              onAddDeck={api.addDeck}
              onToggleCardMastered={api.toggleCardMastered}
              onDeleteDeck={api.deleteDeck}
            />
          )}

          {screen === 'progress' && (
            <ProgressScreen data={api.data} now={now} activeTimer={timer} />
          )}

          {screen === 'settings' && (
            <SettingsScreen
              data={api.data}
              canInstall={canInstall}
              onPromptInstall={promptInstall}
              onUpdateSettings={api.updateSettings}
              onAddSubject={api.addSubject}
              onUpdateSubject={api.updateSubject}
              onDeleteSubject={api.deleteSubject}
              onImportData={api.importData}
              onResetData={api.resetData}
            />
          )}
        </main>

        <footer className="px-4 sm:px-8 py-4 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center max-w-6xl w-full mx-auto">
          <span>StudyFlow AI · Made by Developer Sanidhya</span>
        </footer>
      </div>

      <BottomNav activeScreen={screen} onNavigate={setScreen} />

      {/* Modals */}
      {editingTask !== undefined && (
        <TaskEditor
          initialTask={editingTask}
          appData={api.data}
          onSave={(payload, existingId) => {
            if (existingId) {
              api.updateTask(existingId, payload);
            } else {
              api.addTask(payload);
            }
          }}
          onClose={() => setEditingTask(undefined)}
        />
      )}

      {editingSession && (
        <SessionEditor
          initialSession={editingSession.session}
          defaultDate={editingSession.defaultDate}
          subjects={api.data.subjects}
          tasks={api.data.tasks}
          existingSessions={api.data.schedule}
          onSave={(payload, existingId) => {
            if (existingId) {
              api.updateSession(existingId, payload);
            } else {
              api.addSession(payload);
            }
          }}
          onClose={() => setEditingSession(null)}
        />
      )}
    </div>
  );
      }
        
