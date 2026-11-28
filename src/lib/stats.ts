import type { Achievement, AppData, ScheduleSession } from '@/types';

export const ACHIEVEMENT_CATALOG: Achievement[] = [
  {
    id: 'first_focus',
    title: 'First Deep Work',
    description: 'Complete your very first timed focus session.',
    requirementLabel: '1 focus session',
  },
  {
    id: 'task_finisher',
    title: 'Momentum Builder',
    description: 'Mark 5 study tasks as completed.',
    requirementLabel: '5 tasks done',
  },
  {
    id: 'hour_club',
    title: 'Two-Hour Sprint',
    description: 'Log at least 120 minutes of focused study.',
    requirementLabel: '120 focus min',
  },
  {
    id: 'streak_3',
    title: 'Three-Day Rhythm',
    description: 'Study on 3 consecutive days.',
    requirementLabel: '3-day streak',
  },
  {
    id: 'polymath',
    title: 'Multi-Subject Balance',
    description: 'Log focus sessions across at least 3 different subjects.',
    requirementLabel: '3 subjects studied',
  },
  {
    id: 'deck_creator',
    title: 'Active Recall Architect',
    description: 'Generate or save an AI flashcard & quiz deck.',
    requirementLabel: '1 study deck',
  },
];

export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getLiveBlockStatus(
  session: ScheduleSession,
  now: Date,
): 'live' | 'upcoming' | 'past' | 'completed' {
  if (session.completed) return 'completed';
  const todayStr = formatLocalDate(now);
  if (session.date < todayStr) return 'past';
  if (session.date > todayStr) return 'upcoming';

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const startMins = timeToMinutes(session.startTime);
  const endMins = timeToMinutes(session.endTime);

  if (currentMins >= startMins && currentMins < endMins) return 'live';
  if (currentMins < startMins) return 'upcoming';
  return 'past';
}

export function findConflicts(
  sessions: ScheduleSession[],
  candidate: { id?: string; date: string; startTime: string; endTime: string },
): ScheduleSession[] {
  const start = timeToMinutes(candidate.startTime);
  const end = timeToMinutes(candidate.endTime);
  return sessions.filter((s) => {
    if (candidate.id && s.id === candidate.id) return false;
    if (s.date !== candidate.date) return false;
    const sStart = timeToMinutes(s.startTime);
    const sEnd = timeToMinutes(s.endTime);
    return start < sEnd && end > sStart;
  });
}

export function findNextFreeSlot(
  sessions: ScheduleSession[],
  date: string,
  durationMinutes: number,
  afterMinutes: number,
  dayEndMinutes = 22 * 60,
): { startTime: string; endTime: string } | null {
  const daySessions = sessions
    .filter((s) => s.date === date)
    .map((s) => ({
      start: timeToMinutes(s.startTime),
      end: timeToMinutes(s.endTime),
    }))
    .sort((a, b) => a.start - b.start);

  // Round up to next 15-minute boundary
  let cursor = Math.ceil(afterMinutes / 15) * 15;

  for (const block of daySessions) {
    if (cursor + durationMinutes <= block.start) {
      return {
        startTime: minutesToHHMM(cursor),
        endTime: minutesToHHMM(cursor + durationMinutes),
      };
    }
    if (cursor < block.end) {
      cursor = Math.ceil(block.end / 15) * 15;
    }
  }

  if (cursor + durationMinutes <= dayEndMinutes) {
    return {
      startTime: minutesToHHMM(cursor),
      endTime: minutesToHHMM(cursor + durationMinutes),
    };
  }
  return null;
}

export function computeStreak(data: AppData, now: Date = new Date()): number {
  const activeDates = new Set<string>();
  data.focusSessions.forEach((s) => {
    activeDates.add(formatLocalDate(new Date(s.startedAt)));
  });
  data.tasks.forEach((t) => {
    if (t.completed && t.completedAt) {
      activeDates.add(formatLocalDate(new Date(t.completedAt)));
    }
  });

  let streak = 0;
  const cursor = new Date(now);
  const todayStr = formatLocalDate(cursor);

  // Allow streak to continue if user hasn't studied today yet but studied yesterday
  if (!activeDates.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (activeDates.has(formatLocalDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function checkAchievements(data: AppData): string[] {
  const unlocked = new Set(data.achievements);
  const newlyUnlocked: string[] = [];

  const totalMinutes = data.focusSessions.reduce((acc, s) => acc + s.durationMinutes, 0);
  const completedTasks = data.tasks.filter((t) => t.completed).length;
  const uniqueSubjects = new Set(data.focusSessions.map((s) => s.subjectId)).size;
  const streak = computeStreak(data);

  const checks: Array<[string, boolean]> = [
    ['first_focus', data.focusSessions.length >= 1],
    ['task_finisher', completedTasks >= 5],
    ['hour_club', totalMinutes >= 120],
    ['streak_3', streak >= 3],
    ['polymath', uniqueSubjects >= 3],
    ['deck_creator', data.decks.length >= 1],
  ];

  for (const [id, met] of checks) {
    if (met && !unlocked.has(id)) {
      newlyUnlocked.push(id);
    }
  }
  return newlyUnlocked;
}

export function getTodayFocusMinutes(data: AppData, now: Date = new Date()): number {
  const todayStr = formatLocalDate(now);
  return data.focusSessions
    .filter((s) => formatLocalDate(new Date(s.startedAt)) === todayStr)
    .reduce((sum, s) => sum + s.durationMinutes, 0);
}

export function getRangeDailyBreakdown(
  data: AppData,
  numDays: number,
  now: Date = new Date(),
) {
  const days: Array<{
    date: string;
    label: string;
    shortDate: string;
    totalMinutes: number;
    bySubject: Record<string, number>;
    goalHit: boolean;
  }> = [];

  for (let offset = numDays - 1; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const dateStr = formatLocalDate(d);
    const label = d.toLocaleDateString(undefined, { weekday: 'narrow' });
    const shortDate = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const sessions = data.focusSessions.filter(
      (s) => formatLocalDate(new Date(s.startedAt)) === dateStr,
    );
    const bySubject: Record<string, number> = {};
    let totalMinutes = 0;
    for (const s of sessions) {
      totalMinutes += s.durationMinutes;
      bySubject[s.subjectId] = (bySubject[s.subjectId] || 0) + s.durationMinutes;
    }
    days.push({
      date: dateStr,
      label,
      shortDate,
      totalMinutes,
      bySubject,
      goalHit: totalMinutes >= data.settings.dailyGoalMinutes,
    });
  }
  return days;
}

export function getWeeklyDailyBreakdown(data: AppData, now: Date = new Date()) {
  return getRangeDailyBreakdown(data, 7, now);
}

