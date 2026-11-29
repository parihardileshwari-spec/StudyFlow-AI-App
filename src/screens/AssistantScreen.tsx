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

/**
 * Lightweight Markdown renderer for AI responses.
 * Supports headings, paragraphs, bold/italic, inline code, links,
 * ordered/unordered lists, blockquotes, fenced code blocks, rules and GFM tables.
 * It intentionally renders text as React nodes (never raw HTML).
 */
function renderInlineMarkdown(value: string): React.ReactNode[] {
  const tokenPattern =
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  return value.split(tokenPattern).filter(Boolean).map((token, index) => {
    const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (link) {
      return <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer" className="text-emerald-600 underline break-all dark:text-emerald-400">{link[1]}</a>;
    }
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      return <strong key={index} className="font-semibold">{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith('~~') && token.endsWith('~~')) {
      return <del key={index}>{token.slice(2, -2)}</del>;
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return <code key={index} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.9em] dark:bg-white/10">{token.slice(1, -1)}</code>;
    }
    if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    return token;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  const isTableDivider = (line: string) =>
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);

  const cells = (line: string) =>
    line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) { i++; continue; }

    // Fenced code blocks
    const fence = line.match(/^(```|~~~)\s*([\w+-]*)\s*$/);
    if (fence) {
      const marker = fence[1];
      const language = fence[2];
      i++;
      const code: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith(marker)) {
        code.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <div key={`code-${i}`} className="my-3 overflow-hidden rounded-xl border border-slate-700/30">
          {language && <div className="bg-slate-800 px-3 py-1 text-[10px] uppercase tracking-wide text-slate-300">{language}</div>}
          <pre className="overflow-x-auto bg-slate-900 p-3 text-xs leading-6 text-slate-100"><code>{code.join('\n')}</code></pre>
        </div>,
      );
      continue;
    }

    // Markdown table (GitHub Flavored Markdown)
    if (i + 1 < lines.length && line.includes('|') && isTableDivider(lines[i + 1])) {
      const headers = cells(line);
      const alignments = cells(lines[i + 1]).map((cell) =>
        cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left',
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(cells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`table-${i}`} className="my-3 w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-800">
              <tr>{headers.map((cell, col) => <th key={col} style={{ textAlign: (alignments[col] || 'left') as React.CSSProperties['textAlign'] }} className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">{renderInlineMarkdown(cell)}</th>)}</tr>
            </thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex} className="even:bg-slate-50 dark:even:bg-white/[0.03]">{headers.map((_, col) => <td key={col} style={{ textAlign: (alignments[col] || 'left') as React.CSSProperties['textAlign'] }} className="border-t border-slate-200 px-3 py-2 align-top dark:border-slate-700">{renderInlineMarkdown(row[col] || '')}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(line.replace(/\s/g, ''))) {
      blocks.push(<hr key={`hr-${i}`} className="my-3 border-slate-300 dark:border-slate-600" />);
      i++;
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const cls = level === 1 ? 'mt-3 mb-2 text-lg font-bold' : level === 2 ? 'mt-3 mb-2 text-base font-bold' : 'mt-2 mb-1 text-sm font-semibold';
      const content = renderInlineMarkdown(heading[2]);
      blocks.push(level === 1 ? <h1 key={`h-${i}`} className={cls}>{content}</h1> :
        level === 2 ? <h2 key={`h-${i}`} className={cls}>{content}</h2> :
        <h3 key={`h-${i}`} className={cls}>{content}</h3>);
      i++;
      continue;
    }

    // Blockquotes
    if (line.startsWith('>')) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(<blockquote key={`quote-${i}`} className="my-3 border-l-4 border-emerald-500 pl-3 text-slate-600 dark:text-slate-300">{quote.map((q, idx) => <p key={idx}>{renderInlineMarkdown(q)}</p>)}</blockquote>);
      continue;
    }

    // Ordered and unordered lists
    const bullet = line.match(/^[-*+]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      const items: React.ReactNode[] = [];
      while (i < lines.length) {
        const itemLine = lines[i].trim();
        const match = ordered ? itemLine.match(/^\d+[.)]\s+(.+)$/) : itemLine.match(/^[-*+]\s+(.+)$/);
        if (!match) break;
        items.push(<li key={items.length} className="pl-1">{renderInlineMarkdown(match[1])}</li>);
        i++;
      }
      blocks.push(ordered
        ? <ol key={`ol-${i}`} className="my-2 list-decimal space-y-1 pl-5">{items}</ol>
        : <ul key={`ul-${i}`} className="my-2 list-disc space-y-1 pl-5">{items}</ul>);
      continue;
    }

    // Paragraph; join wrapped source lines into one paragraph.
    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() &&
      !/^(#{1,6})\s+/.test(lines[i].trim()) &&
      !/^```|^~~~/.test(lines[i].trim()) &&
      !/^>\s?/.test(lines[i].trim()) &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !(i + 1 < lines.length && lines[i].includes('|') && isTableDivider(lines[i + 1]))) {
      paragraph.push(lines[i].trim());
      i++;
    }
    blocks.push(<p key={`p-${i}`} className="my-2 first:mt-0 last:mb-0">{renderInlineMarkdown(paragraph.join(' '))}</p>);
  }

  return <div className="text-sm leading-7 break-words [overflow-wrap:anywhere]">{blocks}</div>;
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
  }, [data.chatHistory.length, toolStatus, streaming, data.chatHistory[data.chatHistory.length - 1]?.text]);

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
        <secti
