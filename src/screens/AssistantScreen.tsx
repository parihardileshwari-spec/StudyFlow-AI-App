import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ExternalLink,
  Globe,
  ImagePlus,
  ListChecks,
  Loader2,
  MessageSquare,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWorkspaceContext,
  fileToBase64,
  generateAISchedule,
  generateStudyKitWithAI,
  prioritizeTasksWithAI,
  streamStudyChat,
} from '@/lib/ai';
import { formatLocalDate } from '@/lib/stats';
import { uid } from '@/lib/store';
import type { AIWorkspaceAction, AppData, ChatMessage, ScheduleSession, StudyDeck } from '@/types';

interface AssistantScreenProps {
  data: AppData;
  now: Date;
  onAppendMessage: (msg: ChatMessage) => void;
  onUpdateMessage: (id: string, patch: Partial<ChatMessage>) => void;
  onClearChat: () => void;
  onApplyAIAction: (action: AIWorkspaceAction) => void;
  onReplaceDaySchedule: (date: string, sessions: Array<Omit<ScheduleSession, 'id'>>) => void;
  onUpdateTaskPriority: (id: string, priority: 'high' | 'medium' | 'low') => void;
  onStartFocus: (opts: {
    subjectId: string;
    title: string;
    durationMinutes?: number;
  }) => void;
  onAddDeck: (deck: Omit<StudyDeck, 'id' | 'createdAt'>) => void;
  onToggleCardMastered: (deckId: string, cardId: string) => void;
  onDeleteDeck: (id: string) => void;
}

type AIMode = 'chat' | 'timetable' | 'prioritize' | 'revision';

function renderInlineMarkdown(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((token, index) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return <strong key={index} className="font-semibold">{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return <code key={index} className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[0.92em]">{token.slice(1, -1)}</code>;
    }
    return token;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let listKind: 'ul' | 'ol' | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(<p key={`p-${blocks.length}`} className="my-2 first:mt-0 last:mb-0">{renderInlineMarkdown(paragraph.join(' '))}</p>);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (!listItems.length || !listKind) return;
    const items = listItems.map((item, i) => <li key={i} className="pl-0.5">{renderInlineMarkdown(item)}</li>);
    blocks.push(listKind === 'ol'
      ? <ol key={`ol-${blocks.length}`} className="my-2 list-decimal pl-5 space-y-1">{items}</ol>
      : <ul key={`ul-${blocks.length}`} className="my-2 list-disc pl-5 space-y-1">{items}</ul>);
    listItems = [];
    listKind = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    if (/^([-*_])\1\1+$/.test(line)) { flushParagraph(); flushList(); blocks.push(<hr key={`hr-${blocks.length}`} className="my-3 border-slate-300/70 dark:border-slate-600/70" />); continue; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1].length;
      const cls = level === 1 ? 'text-lg font-bold mt-3 mb-1' : level === 2 ? 'text-base font-bold mt-3 mb-1' : 'text-sm font-semibold mt-2 mb-1';
      blocks.push(<div key={`h-${blocks.length}`} className={cls}>{renderInlineMarkdown(heading[2])}</div>);
      continue;
    }
    const bullet = line.match(/^[-*+]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const nextKind = numbered ? 'ol' : 'ul';
      if (listKind && listKind !== nextKind) flushList();
      listKind = nextKind;
      listItems.push((bullet || numbered)![1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return <div className="text-sm leading-7 break-words">{blocks}</div>;
}

export function AssistantScreen({
  data,
  now,
  onAppendMessage,
  onUpdateMessage,
  onClearChat,
  onApplyAIAction,
  onReplaceDaySchedule,
  onUpdateTaskPriority,
  onStartFocus,
  onAddDeck,
  onToggleCardMastered,
  onDeleteDeck,
}: AssistantScreenProps) {
  const [mode, setMode] = useState<AIMode>('chat');
  const todayStr = formatLocalDate(now);

  // Chat state
  const [input, setInput] = useState('');
  const [useSearch, setUseSearch] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [attachedImg, setAttachedImg] = useState<{
    base64: string;
    mimeType: string;
    preview: string;
  } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Timetable state
  const [ttDate, setTtDate] = useState(todayStr);
  const [ttGoal, setTtGoal] = useState('');
  const [ttLoading, setTtLoading] = useState(false);
  const [ttResult, setTtResult] = useState<{
    strategySummary: string;
    sessions: Array<Omit<ScheduleSession, 'id'>>;
  } | null>(null);
  const [ttApplied, setTtApplied] = useState(false);
  const [ttError, setTtError] = useState<string | null>(null);

  // Prioritize state
  const [prioLoading, setPrioLoading] = useState(false);
  const [prioError, setPrioError] = useState<string | null>(null);
  const [prioResult, setPrioResult] = useState<{
    summary: string;
    ranked: Array<{ taskId: string; recommendedPriority: 'high' | 'medium' | 'low'; reason: string }>;
  } | null>(null);

  // Revision Studio state
  const [studioTopic, setStudioTopic] = useState('');
  const [studioSubjectId, setStudioSubjectId] = useState(data.subjects[0]?.id || '');
  const [studioImg, setStudioImg] = useState<{
    base64: string;
    mimeType: string;
    preview: string;
  } | null>(null);
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(data.decks[0]?.id || null);
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data.chatHistory.length, toolStatus]);

  const handleAttachChatImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setAttachedImg(await fileToBase64(file));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to load image.');
    }
  };

  const sendMessage = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if ((!text && !attachedImg) || streaming) return;

    setChatError(null);
    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      text: text || 'Analyze this attached study material.',
      timestamp: new Date().toISOString(),
      imagePreview: attachedImg?.preview,
    };
    onAppendMessage(userMsg);

    const assistantId = uid('msg');
    onAppendMessage({
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString(),
    });

    const imgPayload = attachedImg;
    if (!promptOverride) setInput('');
    setAttachedImg(null);
    setStreaming(true);
    setToolStatus(null);

    let accumulated = '';
    const collectedActions: AIWorkspaceAction[] = [];

    try {
      await streamStudyChat({
        message: text || 'Analyze this study material and suggest next steps.',
        imageBase64: imgPayload?.base64,
        imageMimeType: imgPayload?.mimeType,
        previousInteractionId: data.lastInteractionId,
        chatHistory: data.chatHistory
          .filter((m) => m.text && !m.text.startsWith('Error:'))
          .slice(-8)
          .map((m) => ({ role: m.role, text: m.text })),
        useSearch,
        workspaceContext: buildWorkspaceContext(data, now),
        onDelta: (chunk) => {
          accumulated += chunk;
          onUpdateMessage(assistantId, { text: accumulated });
        },
        onToolStatus: (status) => setToolStatus(status),
        onActions: (actions) => {
          for (const act of actions) {
            collectedActions.push(act);
            if (act.type === 'start_focus') {
              const p = act.payload;
              const subMatch = data.subjects.find((s) =>
                s.name.toLowerCase().includes(String(p.subjectName || '').toLowerCase()),
              );
              onStartFocus({
                subjectId: subMatch?.id || data.subjects[0]?.id || '',
                title: String(p.title || 'AI Focus Block'),
                durationMinutes: Number(p.durationMinutes) || 25,
              });
            } else {
              onApplyAIAction(act);
            }
          }
          onUpdateMessage(assistantId, { actions: [...collectedActions] });
        },
        onCitations: (citations) => onUpdateMessage(assistantId, { citations }),
        onDone: (interactionId) => {
          onUpdateMessage(assistantId, {
            text:
              accumulated.trim() ||
              (collectedActions.length > 0
                ? 'Workspace updated with your requested changes.'
                : 'Done.'),
            interactionId,
          });
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to stream response.';
      setChatError(msg);
      onUpdateMessage(assistantId, { text: accumulated || `Error: ${msg}` });
    } finally {
      setStreaming(false);
      setToolStatus(null);
    }
  };

  const handleGenerateTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    setTtLoading(true);
    setTtError(null);
    setTtApplied(false);
    try {
      const isToday = ttDate === todayStr;
      const res = await generateAISchedule({
        date: ttDate,
        currentTime: isToday ? now.toTimeString().slice(0, 5) : data.settings.preferredStudyStart,
        preferredStart: data.settings.preferredStudyStart,
        preferredEnd: data.settings.preferredStudyEnd,
        focusGoal: ttGoal.trim() || undefined,
        data,
      });
      setTtResult(res);
    } catch (err) {
      setTtError(err instanceof Error ? err.message : 'Failed to generate timetable.');
    } finally {
      setTtLoading(false);
    }
  };

  const handleRunPrioritize = async () => {
    setPrioLoading(true);
    setPrioError(null);
    try {
      const res = await prioritizeTasksWithAI({ data, now });
      setPrioResult(res);
    } catch (err) {
      setPrioError(err instanceof Error ? err.message : 'Failed to prioritize tasks.');
    } finally {
      setPrioLoading(false);
    }
  };

  const handleGenerateStudyKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studioTopic.trim() && !studioImg) {
      setStudioError('Enter notes/a topic or attach an image of your notes.');
      return;
    }
    setStudioError(null);
    setStudioLoading(true);
    try {
      const subject = data.subjects.find((s) => s.id === studioSubjectId);
      const res = await generateStudyKitWithAI({
        topicOrNotes: studioTopic.trim(),
        imageBase64: studioImg?.base64,
        imageMimeType: studioImg?.mimeType,
        subjectName: subject?.name || 'General Studies',
      });
      onAddDeck({
        title: res.title || studioTopic.trim() || 'Active Recall Deck',
        subjectId: studioSubjectId,
        flashcards: (res.flashcards || []).map((c) => ({
          id: uid('fc'),
          front: c.front,
          back: c.back,
          mastered: false,
        })),
        quiz: (res.quiz || []).map((q) => ({
          id: uid('qz'),
          question: q.question,
          options: q.options || [],
          correctIndex: q.correctIndex ?? 0,
          explanation: q.explanation || '',
        })),
      });
      setStudioTopic('');
      setStudioImg(null);
      setQuizAnswers({});
      setFlippedCards({});
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : 'Failed to generate study deck.');
    } finally {
      setStudioLoading(false);
    }
  };

  const selectedDeck = data.decks.find((d) => d.id === activeDeckId) || data.decks[0] || null;
  const subjectMap = new Map(data.subjects.map((s) => [s.id, s]));

  return (
    <div className="space-y-4">
      {/* Header matching screenshot */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            AI Assistant
            <Sparkles className="w-5 h-5 text-[#10B981]" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your smarter study companion · Gemini AI
          </p>
        </div>
        {mode === 'chat' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUseSearch((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl border flex items-center gap-1.5 whitespace-nowrap ${
                useSearch
                  ? 'bg-emerald-500/15 border-[#10B981] text-emerald-700 dark:text-[#14B8A6]'
                  : 'bg-white dark:bg-[#131A1D] border-slate-200 dark:border-[#1E272B] text-slate-500 dark:text-slate-400'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Web {useSearch ? 'On' : 'Off'}
            </button>
            {data.chatHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                className="px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-[#1E272B] text-slate-500 hover:text-red-500"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4 Mode Pills matching screenshot */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            ['chat', 'Chat', MessageSquare],
            ['timetable', 'Timetable', Calendar],
            ['prioritize', 'Prioritize', ListChecks],
            ['revision', 'Revision', RotateCw],
          ] as Array<[AIMode, string, typeof MessageSquare]>
        ).map(([id, label, Icon]) => {
          const active = mode === id;
          return (
            <button
              key={id}
              onClick={() => setMode(id)}
              className={`px-4 py-2 text-xs font-semibold rounded-full flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#10B981] text-slate-950'
                  : 'bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Mode 1: Chat */}
      {mode === 'chat' && (
        <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] flex flex-col h-[calc(100vh-16rem)] min-h-[430px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {data.chatHistory.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#182125] text-[#10B981] flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Start a conversation
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Ask for study plans, upload problem photos, or command AI to schedule sessions and tasks live.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  {[
                    'Schedule 2 deep-work blocks for my pending tasks today',
                    'Create a task with 4 subtasks for revising Calculus',
                    'Explain Big-O time complexity with quick examples',
                  ].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendMessage(p)}
                      className="w-full text-left px-3.5 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] hover:border-emerald-500/40 text-slate-700 dark:text-slate-300"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              data.chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-[#10B981] text-slate-950 font-medium'
                        : 'bg-slate-50 dark:bg-[#192226] border border-slate-200 dark:border-[#243035] text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {msg.imagePreview && (
                      <img
                        src={msg.imagePreview}
                        alt="Uploaded study attachment"
                        className="max-h-48 rounded-lg object-contain"
                      />
                    )}
                    <div>{msg.text ? <MarkdownMessage text={msg.text} /> : (streaming ? <span className="inline-flex items-center gap-2 text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking…</span> : null)}</div>
                    {msg.actions && msg.actions.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/60 dark:border-[#243035] space-y-1">
                        {msg.actions.map((act, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-[#14B8A6] font-medium"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>{act.summary}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/60 dark:border-[#243035] flex flex-wrap gap-2">
                        {msg.citations.map((c, idx) => (
                          <a
                            key={idx}
                            href={c.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-[#14B8A6] hover:underline"
                          >
                            <span>{c.title}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {toolStatus && (
              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-[#14B8A6]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{toolStatus}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {chatError && (
            <div className="mx-4 mb-2 p-2.5 text-xs text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl">
              {chatError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 border-t border-slate-200 dark:border-[#1E272B] space-y-2"
          >
            {attachedImg && (
              <div className="flex items-center gap-2 p-2 bg-slate-50 dark:bg-[#0B0F11] rounded-xl w-fit border border-slate-200 dark:border-[#1E272B]">
                <img
                  src={attachedImg.preview}
                  alt="Preview"
                  className="h-10 w-10 object-cover rounded"
                />
                <span className="text-xs text-slate-500">Image attached</span>
                <button
                  type="button"
                  onClick={() => setAttachedImg(null)}
                  className="p-1 text-slate-400 hover:text-red-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label
                className="p-2.5 rounded-xl border border-slate-200 dark:border-[#1E272B] hover:border-emerald-500/50 cursor-pointer text-slate-500 dark:text-slate-400 shrink-0"
                title="Attach problem or notes photo"
              >
                <ImagePlus className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAttachChatImage}
                />
              </label>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask your AI study companion..."
                className="flex-1 px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <button
                type="submit"
                disabled={streaming || (!input.trim() && !attachedImg)}
                className="p-2.5 rounded-xl bg-[#10B981] hover:bg-[#0E9F7E] disabled:opacity-50 text-slate-950 shrink-0"
                aria-label="Send message"
              >
                {streaming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Mode 2: Timetable Builder */}
      {mode === 'timetable' && (
        <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              AI Real-Time Timetable Architect
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generates conflict-free study blocks around your live clock, pending tasks, and exams.
            </p>
          </div>

          <form onSubmit={handleGenerateTimetable} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="date"
              value={ttDate}
              onChange={(e) => setTtDate(e.target.value)}
              className="sm:col-span-3 px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
            />
            <input
              type="text"
              value={ttGoal}
              onChange={(e) => setTtGoal(e.target.value)}
              placeholder="Optional focus (e.g. Heavy Math exam prep + Physics lab)"
              className="sm:col-span-6 px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
            />
            <button
              type="submit"
              disabled={ttLoading}
              className="sm:col-span-3 px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center justify-center gap-1.5"
            >
              {ttLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Generate Plan
            </button>
          </form>

          {ttError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500">
              {ttError}
            </div>
          )}

          {ttResult && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#1E272B]">
              <p className="text-xs text-emerald-700 dark:text-[#14B8A6]">
                {ttResult.strategySummary}
              </p>
              <div className="divide-y divide-slate-200 dark:divide-[#1E272B] border border-slate-200 dark:border-[#1E272B] rounded-xl overflow-hidden">
                {ttResult.sessions.map((s, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono text-emerald-600 dark:text-[#14B8A6] mr-2">
                        {s.startTime}–{s.endTime}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-white">{s.title}</span>
                    </div>
                    <span className="text-slate-400">
                      {subjectMap.get(s.subjectId)?.code || 'STUDY'}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onReplaceDaySchedule(ttDate, ttResult.sessions);
                  setTtApplied(true);
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {ttApplied ? 'Applied to Schedule' : `Apply to ${ttDate} Schedule`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Mode 3: AI Task Prioritizer */}
      {mode === 'prioritize' && (
        <section className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                AI Task Prioritization Engine
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Ranks your {data.tasks.filter((t) => !t.completed).length} pending tasks by exam deadlines and urgency.
              </p>
            </div>
            <button
              type="button"
              disabled={prioLoading || data.tasks.filter((t) => !t.completed).length === 0}
              onClick={handleRunPrioritize}
              className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] disabled:opacity-50 text-slate-950 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              {prioLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Analyze & Rank Tasks
            </button>
          </div>

          {prioError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-500">
              {prioError}
            </div>
          )}

          {prioResult && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-[#1E272B]">
              <p className="text-xs text-emerald-700 dark:text-[#14B8A6]">{prioResult.summary}</p>
              <div className="space-y-2">
                {prioResult.ranked.map((item, idx) => {
                  const task = data.tasks.find((t) => t.id === item.taskId);
                  if (!task) return null;
                  return (
                    <div
                      key={item.taskId}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {idx + 1}. {task.title}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateTaskPriority(task.id, item.recommendedPriority)}
                        className="px-2.5 py-1 text-[11px] font-medium border border-emerald-500/40 text-emerald-700 dark:text-[#14B8A6] rounded-lg whitespace-nowrap shrink-0"
                      >
                        Set {item.recommendedPriority}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mode 4: Revision Studio (Flashcards & Quiz) */}
      {mode === 'revision' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleGenerateStudyKit}
              className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 space-y-3"
            >
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Revision Flashcards & Quiz
              </h3>
              <select
                value={studioSubjectId}
                onChange={(e) => setStudioSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              >
                {data.subjects.length === 0 && <option value="">General Study</option>}
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
              <textarea
                rows={4}
                value={studioTopic}
                onChange={(e) => setStudioTopic(e.target.value)}
                placeholder="Paste notes or topic (e.g., Operating Systems Deadlocks & Semaphores)..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B]"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-[#1E272B] rounded-xl cursor-pointer flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {studioImg ? 'Photo Ready' : 'Notes Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setStudioImg(await fileToBase64(f));
                    }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={studioLoading}
                  className="px-4 py-2 text-xs font-semibold bg-[#10B981] hover:bg-[#0E9F7E] text-slate-950 rounded-xl flex items-center gap-1.5"
                >
                  {studioLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Generate Kit
                </button>
              </div>
              {studioError && (
                <div className="p-2.5 text-xs text-red-500 bg-red-500/10 rounded-xl">
                  {studioError}
                </div>
              )}
            </form>

            <div className="rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Saved Decks ({data.decks.length})
              </h4>
              {data.decks.length === 0 ? (
                <p className="text-xs text-slate-500">No revision decks yet.</p>
              ) : (
                data.decks.map((deck) => (
                  <div key={deck.id} className="flex items-center justify-between gap-2 py-1">
                    <button
                      type="button"
                      onClick={() => setActiveDeckId(deck.id)}
                      className={`text-left text-xs truncate flex-1 ${
                        selectedDeck?.id === deck.id
                          ? 'text-emerald-600 dark:text-[#14B8A6] font-semibold'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {deck.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDeck(deck.id)}
                      className="text-slate-400 hover:text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A1D] border border-slate-200 dark:border-[#1E272B] p-5">
            {!selectedDeck ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-2">
                <BookOpen className="w-7 h-7 text-slate-400" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generate or select a deck to practice active recall.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {selectedDeck.title}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedDeck.flashcards.map((card) => {
                    const flipped = Boolean(flippedCards[card.id]);
                    return (
                      <div
                        key={card.id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] flex flex-col justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFlippedCards((p) => ({ ...p, [card.id]: !p[card.id] }))
                          }
                          className="text-left space-y-1"
                        >
                          <div className="text-[10px] text-slate-400 flex justify-between">
                            <span>{flipped ? 'Answer' : 'Prompt'}</span>
                            <RotateCw className="w-3 h-3" />
                          </div>
                          <p className="text-xs font-medium text-slate-900 dark:text-white">
                            {flipped ? card.back : card.front}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCardMastered(selectedDeck.id, card.id)}
                          className={`text-[11px] font-medium flex items-center gap-1 ${
                            card.mastered ? 'text-[#10B981]' : 'text-slate-400'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {card.mastered ? 'Mastered' : 'Mark mastered'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#1E272B] space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Checkpoint Quiz
                  </h4>
                  {selectedDeck.quiz.map((q, idx) => {
                    const chosen = quizAnswers[q.id];
                    const answered = chosen !== undefined;
                    return (
                      <div
                        key={q.id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F11] border border-slate-200 dark:border-[#1E272B] space-y-2"
                      >
                        <p className="text-xs font-medium text-slate-900 dark:text-white">
                          {idx + 1}. {q.question}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, optIdx) => {
                            const isCorrect = optIdx === q.correctIndex;
                            const isSelected = chosen === optIdx;
                            let cls =
                              'border-slate-200 dark:border-[#1E272B] text-slate-700 dark:text-slate-300';
                            if (answered) {
                              if (isCorrect) cls = 'border-[#10B981] bg-emerald-500/15 text-[#10B981]';
                              else if (isSelected) cls = 'border-red-500 bg-red-500/15 text-red-400';
                            }
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                onClick={() => setQuizAnswers((p) => ({ ...p, [q.id]: optIdx }))}
                                className={`px-3 py-2 text-xs text-left rounded-lg border ${cls}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {answered && q.explanation && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
