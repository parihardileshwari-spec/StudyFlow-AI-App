import { useState } from 'react';
import { ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import type { Subject } from '@/types';
import { uid } from '@/lib/store';

interface WelcomeProps {
  initialUserName: string;
  initialGoal: string;
  initialDailyMinutes: number;
  initialSubjects: Subject[];
  onContinue: (payload: {
    userName: string;
    academicGoal: string;
    dailyGoalMinutes: number;
    subjects: Subject[];
  }) => void;
}

const PALETTE = ['#2563EB', '#0D9488', '#D97706', '#7C3AED', '#DC2626', '#0284C7'];

export function Welcome({
  initialUserName,
  initialGoal,
  initialDailyMinutes,
  initialSubjects,
  onContinue,
}: WelcomeProps) {
  const [userName, setUserName] = useState(initialUserName);
  const [academicGoal, setAcademicGoal] = useState(initialGoal);
  const [dailyHours, setDailyHours] = useState(Math.max(1, Math.round(initialDailyMinutes / 60)));
  const [subjects, setSubjects] = useState<Subject[]>(initialSubjects);
  const [newSubName, setNewSubName] = useState('');
  const [newSubCode, setNewSubCode] = useState('');

  const handleAddSubject = () => {
    if (!newSubName.trim()) return;
    const color = PALETTE[subjects.length % PALETTE.length];
    setSubjects((prev) => [
      ...prev,
      {
        id: uid('sub'),
        name: newSubName.trim(),
        code: newSubCode.trim() || `COURSE ${prev.length + 1}`,
        color,
        targetHoursPerWeek: 5,
      },
    ]);
    setNewSubName('');
    setNewSubCode('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onContinue({
      userName,
      academicGoal,
      dailyGoalMinutes: dailyHours * 60,
      subjects,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0A0D0E] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-8 sm:px-8">
      <div className="max-w-4xl w-full mx-auto my-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Editorial Intro Column */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl p-7">
            <div>
              <p className="text-xs font-semibold text-emerald-600 dark:text-[#14B8A6] tracking-wide">
                StudyFlow AI Workspace
              </p>
              <h1 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                Real-time academic clarity, engineered around your clock.
              </h1>
              <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Plan conflict-free blocks, break down complex syllabi from photos or prompts, stay locked in with precision focus sessions, and track true study mastery.
              </p>

              <div className="mt-8 space-y-4 border-t border-slate-200 dark:border-[#1E272B] pt-6">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Live Schedule & Conflict Engine
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Second-by-second session tracking and instant AI day rebalancing.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Gemini 4 Multimodal Study Architect
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Turns handwritten notes or syllabus photos into tasks, flashcards, and live calendar blocks.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-[#14B8A6] flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Acoustic Focus Timer & Soundscapes
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Drift-free timer with synthesized brown noise, rain, and beta binaural audio.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200 dark:border-[#1E272B] text-xs text-slate-500 dark:text-slate-400">
              Made by Developer Sanidhya
            </div>
          </div>

          {/* Setup Form Column */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] rounded-2xl p-7 flex flex-col justify-between"
          >
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  Configure your study workspace
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Personalize your subjects and daily deep-work target. You can edit everything later.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="e.g. Sanidhya"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Daily Study Target (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={dailyHours}
                    onChange={(e) => setDailyHours(Number(e.target.value) || 3)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Primary Semester / Exam Goal
                </label>
                <input
                  type="text"
                  value={academicGoal}
                  onChange={(e) => setAcademicGoal(e.target.value)}
                  placeholder="e.g. Crack midterms with 9+ GPA and finish algorithms project"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Active Subjects ({subjects.length})
                  </label>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {subjects.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between px-3 py-2 bg-slate-50/70 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="text-sm font-medium truncate">{sub.name}</span>
                        <span className="text-xs text-slate-400 font-mono shrink-0">
                          {sub.code}
                        </span>
                      </div>
                      {subjects.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSubjects((prev) => prev.filter((s) => s.id !== sub.id))}
                          className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                          aria-label={`Remove ${sub.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="Add subject name..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                  />
                  <input
                    type="text"
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value)}
                    placeholder="Code (e.g. BIO 101)"
                    className="sm:w-32 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-[#10B981]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubject}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-7 pt-5 border-t border-slate-200 dark:border-[#1E272B] flex items-center justify-between gap-4">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Real-time local persistence active
              </span>
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-semibold text-slate-950 bg-[#10B981] hover:bg-[#0E9F7E] rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                Enter StudyFlow AI
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
