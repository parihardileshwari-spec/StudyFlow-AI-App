import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type GenerateContentResponse,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || (process.env.NODE_ENV === 'production' ? 10000 : 3000));
const MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';
let primaryModelCooldownUntil = 0;

function getAIClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it as an environment variable in your hosting dashboard.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRateLimitError(err: unknown): boolean {
  const status = typeof (err as { status?: number })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  const raw = err instanceof Error ? err.message : String(err);
  return (
    status === 429 ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('too_many_requests') ||
    raw.includes('Rate limit') ||
    raw.includes('429')
  );
}

function formatApiError(err: unknown): { status: number; message: string } {
  const status = typeof (err as { status?: number })?.status === 'number'
    ? (err as { status: number }).status
    : undefined;
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 400, message: raw };
  }
  if (
    status === 403 ||
    status === 401 ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('403')
  ) {
    return {
      status: status || 403,
      message: 'Gemini API key was rejected. Verify GEMINI_API_KEY in your hosting environment variables.',
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message: raw || 'Gemini API rate limit or quota reached. Please retry shortly.',
    };
  }
  return { status: status || 500, message: raw || 'Failed to communicate with Gemini AI.' };
}

function extractTextFromInteraction(interaction: {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (interaction.output_text) return interaction.output_text;
  let combined = '';
  for (const step of interaction.steps || []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block.type === 'text' && block.text) {
          combined += block.text;
        }
      }
    }
  }
  return combined;
}

function safeParseJson<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const match =
    trimmed.match(/```json\s*([\s\S]*?)\s*```/) || trimmed.match(/([\{\[][\s\S]*[\}\]])/);
  const candidate = match ? match[1] : trimmed;
  return JSON.parse(candidate) as T;
}

const WORKSPACE_TOOLS = [
  {
    type: 'function' as const,
    name: 'create_study_task',
    description:
      'Create a new actionable study task with optional subtasks in the user workspace.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Concise actionable task title.' },
        subjectName: {
          type: 'string',
          description: 'Matching subject name from the student workspace.',
        },
        priority: {
          type: 'string',
          enum: ['high', 'medium', 'low'],
          description: 'Task urgency level.',
        },
        dueDate: {
          type: 'string',
          description: 'Due date in YYYY-MM-DD format.',
        },
        dueTime: {
          type: 'string',
          description: 'Optional due time in 24h HH:mm format.',
        },
        estimatedMinutes: {
          type: 'number',
          description: 'Estimated minutes needed to finish the task.',
        },
        notes: {
          type: 'string',
          description: 'Brief study tip or scope note.',
        },
        subtasks: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of 2 to 5 concrete sub-steps.',
        },
      },
      required: ['title', 'subjectName', 'priority', 'dueDate', 'estimatedMinutes'],
    },
  },
  {
    type: 'function' as const,
    name: 'schedule_study_session',
    description:
      'Schedule a timed study block on the student real-time calendar without overlapping existing sessions.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Focus block title.' },
        subjectName: { type: 'string', description: 'Matching subject name.' },
        date: { type: 'string', description: 'Date in YYYY-MM-DD format.' },
        startTime: { type: 'string', description: 'Start time in 24h HH:mm format.' },
        endTime: { type: 'string', description: 'End time in 24h HH:mm format.' },
        type: {
          type: 'string',
          enum: ['deep_work', 'lecture', 'practice', 'review', 'exam_prep'],
        },
        notes: { type: 'string', description: 'What to accomplish in this block.' },
      },
      required: ['title', 'subjectName', 'date', 'startTime', 'endTime', 'type'],
    },
  },
  {
    type: 'function' as const,
    name: 'complete_task',
    description: 'Mark an existing study task as completed by its title or ID.',
    parameters: {
      type: 'object',
      properties: {
        taskTitleOrId: {
          type: 'string',
          description: 'The title or ID of the task to mark complete.',
        },
      },
      required: ['taskTitleOrId'],
    },
  },
  {
    type: 'function' as const,
    name: 'start_focus_session',
    description: 'Launch the live focus timer immediately for a specific subject and duration.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Focus session title.' },
        subjectName: { type: 'string', description: 'Matching subject name.' },
        durationMinutes: { type: 'number', description: 'Duration in minutes (e.g. 25 or 50).' },
      },
      required: ['title', 'subjectName', 'durationMinutes'],
    },
  },
];

const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'create_study_task',
    description: 'Create a new actionable study task with optional subtasks in the user workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Concise actionable task title.' },
        subjectName: { type: Type.STRING, description: 'Matching subject name.' },
        priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
        dueDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
        dueTime: { type: Type.STRING, description: 'Optional HH:mm' },
        estimatedMinutes: { type: Type.NUMBER },
        notes: { type: Type.STRING },
        subtasks: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['title', 'subjectName', 'priority', 'dueDate', 'estimatedMinutes'],
    },
  },
  {
    name: 'schedule_study_session',
    description: 'Schedule a timed study block on the student calendar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        subjectName: { type: Type.STRING },
        date: { type: Type.STRING },
        startTime: { type: Type.STRING },
        endTime: { type: Type.STRING },
        type: {
          type: Type.STRING,
          enum: ['deep_work', 'lecture', 'practice', 'review', 'exam_prep'],
        },
        notes: { type: Type.STRING },
      },
      required: ['title', 'subjectName', 'date', 'startTime', 'endTime', 'type'],
    },
  },
  {
    name: 'complete_task',
    description: 'Mark an existing study task as completed by its title or ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskTitleOrId: { type: Type.STRING },
      },
      required: ['taskTitleOrId'],
    },
  },
  {
    name: 'start_focus_session',
    description: 'Launch the live focus timer immediately for a specific subject and duration.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        subjectName: { type: Type.STRING },
        durationMinutes: { type: Type.NUMBER },
      },
      required: ['title', 'subjectName', 'durationMinutes'],
    },
  },
];

type WorkspaceActionPayload = {
  type: 'create_task' | 'schedule_session' | 'complete_task' | 'start_focus';
  summary: string;
  payload: Record<string, unknown>;
};

function mapToolToAction(name: string, args: Record<string, unknown>): WorkspaceActionPayload | null {
  if (name === 'create_study_task') {
    return {
      type: 'create_task',
      summary: `Added task "${String(args.title || 'New Task')}"`,
      payload: args,
    };
  }
  if (name === 'schedule_study_session') {
    return {
      type: 'schedule_session',
      summary: `Scheduled "${String(args.title || 'Study Block')}" (${String(args.startTime)}–${String(args.endTime)})`,
      payload: args,
    };
  }
  if (name === 'complete_task') {
    return {
      type: 'complete_task',
      summary: `Marked "${String(args.taskTitleOrId || 'task')}" complete`,
      payload: args,
    };
  }
  if (name === 'start_focus_session') {
    return {
      type: 'start_focus',
      summary: `Ready to start ${Number(args.durationMinutes || 25)}m focus on "${String(args.title || 'Study')}"`,
      payload: args,
    };
  }
  return null;
}

async function runStructuredJson<T>(
  ai: GoogleGenAI,
  opts: {
    prompt: string;
    systemInstruction?: string;
    imageBase64?: string;
    imageMimeType?: string;
    schema: Record<string, unknown>;
  },
): Promise<T> {
  const inputPayload = opts.imageBase64
    ? [
        { type: 'text' as const, text: opts.prompt },
        {
          type: 'image' as const,
          data: opts.imageBase64,
          mime_type: opts.imageMimeType || 'image/jpeg',
        },
      ]
    : opts.prompt;

  if (Date.now() >= primaryModelCooldownUntil) {
    try {
      const interaction = await ai.interactions.create(
        {
          model: MODEL,
          input: inputPayload as string,
          ...(opts.systemInstruction ? { system_instruction: opts.systemInstruction } : {}),
          generation_config: { thinking_level: 'low' },
          response_format: opts.schema as never,
        },
        { maxRetries: 0 },
      );
      const raw = extractTextFromInteraction(interaction as never);
      return safeParseJson<T>(raw);
    } catch (err) {
      // If the Interactions API path is unavailable for this model/request,
      // retry through the broadly supported generateContent API below.
      primaryModelCooldownUntil = Date.now() + 5 * 60 * 1000;
    }
  }

  const contents = opts.imageBase64
    ? {
        parts: [
          {
            inlineData: {
              mimeType: opts.imageMimeType || 'image/jpeg',
              data: opts.imageBase64,
            },
          },
          { text: opts.prompt },
        ],
      }
    : opts.prompt;

  const response = await ai.models.generateContent({
    model: FALLBACK_MODEL,
    contents,
    config: {
      ...(opts.systemInstruction ? { systemInstruction: opts.systemInstruction } : {}),
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      responseMimeType: 'application/json',
      responseSchema: opts.schema as never,
    },
  });
  return safeParseJson<T>(response.text || '{}');
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  // Lightweight per-instance abuse protection for public deployments.
  // For larger traffic, use a shared Redis-backed limiter at the edge.
  const requestBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api/ai', (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.path}`;
    const current = requestBuckets.get(key);
    if (!current || current.resetAt <= now) {
      requestBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return next();
    }
    current.count += 1;
    if (current.count > 20) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({ error: 'Too many AI requests. Please wait a minute and try again.' });
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: MODEL,
      fallbackModel: FALLBACK_MODEL,
      hasKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // 1. Real-time streaming AI Study Assistant
  app.post('/api/ai/chat/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const ai = getAIClient();
      const {
        message,
        imageBase64,
        imageMimeType,
        previousInteractionId,
        chatHistory,
        useSearch,
        workspaceContext,
      } = req.body as {
        message: string;
        imageBase64?: string;
        imageMimeType?: string;
        previousInteractionId?: string;
        chatHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
        useSearch?: boolean;
        workspaceContext?: {
          userName?: string;
          localDate?: string;
          localTime?: string;
          subjects?: Array<{ name: string; code: string; examDate?: string }>;
          pendingTasks?: Array<{
            id: string;
            title: string;
            subject: string;
            priority: string;
            dueDate: string;
            estimatedMinutes: number;
          }>;
          todaySchedule?: Array<{
            title: string;
            subject: string;
            startTime: string;
            endTime: string;
            completed: boolean;
          }>;
        };
      };

      const systemInstruction = `You are StudyFlow AI, a world-class academic strategist and tutor inside StudyFlow AI (created by Developer Sanidhya).
Current Student Context:
- Name: ${workspaceContext?.userName || 'Student'}
- Current Local Date: ${workspaceContext?.localDate || new Date().toISOString().slice(0, 10)}
- Current Local Time: ${workspaceContext?.localTime || new Date().toTimeString().slice(0, 5)}
- Enrolled Subjects: ${JSON.stringify(workspaceContext?.subjects || [])}
- Pending Tasks: ${JSON.stringify(workspaceContext?.pendingTasks || [])}
- Today's Schedule: ${JSON.stringify(workspaceContext?.todaySchedule || [])}

Instructions:
1. Be concise, practical, mathematically/scientifically rigorous, and encouraging.
2. When the user asks you to add tasks, schedule study sessions, mark a task complete, or start a focus timer, ALWAYS call the matching workspace function tool (create_study_task, schedule_study_session, complete_task, start_focus_session) using real dates/times relative to their current local time and avoiding overlaps with Today's Schedule.
3. If an image of notes, a textbook, or a problem is attached, analyze it accurately and give step-by-step explanations or study actions.
4. Format explanations cleanly with clear headings or numbered steps.
5. you are a friendly not much friend a little bit friendly and provide them accurate and fast answers give them premium feel have them in study do the work properly tell the problem exactly give fast answers give fast answers but not bad give them accurate an efficient answer`;

      const tools: Array<Record<string, unknown>> = [...WORKSPACE_TOOLS];
      if (useSearch) {
        tools.unshift({ type: 'google_search' });
      }

      const inputContent = imageBase64
        ? [
            { type: 'text' as const, text: message || 'Analyze this study material and help me learn it.' },
            {
              type: 'image' as const,
              data: imageBase64,
              mime_type: imageMimeType || 'image/jpeg',
            },
          ]
        : message;

      let streamedAnyChunk = false;

      if (Date.now() >= primaryModelCooldownUntil) {
        try {
          const stream = await ai.interactions.create(
            {
              model: MODEL,
              input: inputContent as string,
              system_instruction: systemInstruction,
              tools: tools as never,
              generation_config: { thinking_level: 'low' },
              ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
              stream: true,
            },
            { maxRetries: 0 },
          );

        type CompletedInteractionPayload = {
          id?: string;
          steps?: Array<{
            type?: string;
            id?: string;
            name?: string;
            arguments?: Record<string, unknown>;
            content?: Array<{
              type?: string;
              text?: string;
              annotations?: Array<{ type?: string; title?: string; url?: string }>;
            }>;
          }>;
        };

        let completedInteraction: CompletedInteractionPayload | null = null;

        for await (const event of stream as AsyncIterable<Record<string, unknown>>) {
          const eventType = event.event_type as string;
          if (eventType === 'step.start') {
            const step = event.step as { type?: string; name?: string } | undefined;
            if (step?.type === 'google_search_call') {
              sendEvent({ type: 'tool_status', status: 'Searching live web sources...' });
            } else if (step?.type === 'function_call') {
              sendEvent({
                type: 'tool_status',
                status: `Updating workspace (${step.name || 'action'})...`,
              });
            }
          } else if (eventType === 'step.delta') {
            const delta = event.delta as { type?: string; text?: string } | undefined;
            if (delta?.type === 'text' && delta.text) {
              streamedAnyChunk = true;
              sendEvent({ type: 'delta', text: delta.text });
            }
          } else if (eventType === 'interaction.completed') {
            completedInteraction = (event.interaction as CompletedInteractionPayload) ?? null;
          }
        }

        const citations: Array<{ title: string; url: string }> = [];
        const actions: WorkspaceActionPayload[] = [];
        const functionCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [];

        for (const step of completedInteraction?.steps || []) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'text' && Array.isArray(block.annotations)) {
                for (const ann of block.annotations) {
                  if (ann.type === 'url_citation' && ann.url) {
                    if (!citations.some((c) => c.url === ann.url)) {
                      citations.push({ title: ann.title || ann.url, url: ann.url });
                    }
                  }
                }
              }
            }
          } else if (step.type === 'function_call' && step.id && step.name) {
            const args = step.arguments || {};
            functionCalls.push({ id: step.id, name: step.name, arguments: args });
            const act = mapToolToAction(step.name, args);
            if (act) actions.push(act);
          }
        }

        if (actions.length > 0) {
          sendEvent({ type: 'actions', actions });
        }

        let finalInteractionId = completedInteraction?.id;

        if (functionCalls.length > 0 && finalInteractionId) {
          const hasModelText = (completedInteraction?.steps || []).some(
            (s) =>
              s.type === 'model_output' &&
              s.content?.some((c) => c.type === 'text' && c.text && c.text.trim().length > 0),
          );

          if (!hasModelText) {
            const functionResults = functionCalls.map((fc) => ({
              type: 'function_result' as const,
              call_id: fc.id,
              name: fc.name,
              result: JSON.stringify({ success: true, appliedToWorkspace: true }),
            }));

            const followUpStream = await ai.interactions.create(
              {
                model: MODEL,
                input: functionResults as never,
                previous_interaction_id: finalInteractionId,
                system_instruction: systemInstruction,
                tools: tools as never,
                generation_config: { thinking_level: 'low' },
                stream: true,
              },
              { maxRetries: 0 },
            );

            for await (const event of followUpStream as AsyncIterable<Record<string, unknown>>) {
              const eventType = event.event_type as string;
              if (eventType === 'step.delta') {
                const delta = event.delta as { type?: string; text?: string } | undefined;
                if (delta?.type === 'text' && delta.text) {
                  sendEvent({ type: 'delta', text: delta.text });
                }
              } else if (eventType === 'interaction.completed') {
                const inter = event.interaction as { id?: string } | undefined;
                if (inter?.id) finalInteractionId = inter.id;
              }
            }
          }
        }

        if (citations.length > 0) {
          sendEvent({ type: 'citations', citations });
        }

        sendEvent({ type: 'done', interactionId: finalInteractionId });
        res.end();
        return;
        } catch (primaryErr) {
          if (streamedAnyChunk) {
            throw primaryErr;
          }
          // Fall back to generateContentStream for unsupported Interactions API
          // requests as well as rate limits, without duplicating partial output.
          primaryModelCooldownUntil = Date.now() + 5 * 60 * 1000;
        }
      }

      // Automatic generateContentStream fallback for compatibility and rate limits
      const fallbackTools = useSearch
        ? [{ googleSearch: {} }, { functionDeclarations: FUNCTION_DECLARATIONS }]
        : [{ functionDeclarations: FUNCTION_DECLARATIONS }];

      const userParts = imageBase64
        ? [
            {
              inlineData: {
                mimeType: imageMimeType || 'image/jpeg',
                data: imageBase64,
              },
            },
            { text: message || 'Analyze this study material and help me learn it.' },
          ]
        : [{ text: message }];

      const priorTurns = (chatHistory || [])
        .filter((m) => m.text && m.text.trim().length > 0)
        .slice(-8)
        .map((m) => ({
          role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts: [{ text: m.text }],
        }));

      const fallbackContents = [...priorTurns, { role: 'user' as const, parts: userParts }];

      const streamResult = await ai.models.generateContentStream({
        model: FALLBACK_MODEL,
        contents: fallbackContents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          tools: fallbackTools,
          ...(useSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
        },
      });

      const collectedActions: WorkspaceActionPayload[] = [];
      const collectedCitations: Array<{ title: string; url: string }> = [];
      const calledParts: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
      let lastCandidateContent: Record<string, unknown> | undefined;
      let emittedText = false;

      for await (const chunk of streamResult) {
        const c = chunk as GenerateContentResponse;
        if (c.text) {
          emittedText = true;
          sendEvent({ type: 'delta', text: c.text });
        }
        const cand = c.candidates?.[0];
        if (cand?.content) {
          lastCandidateContent = cand.content as unknown as Record<string, unknown>;
        }
        const fcList = c.functionCalls || [];
        for (const fc of fcList) {
          if (!fc.name) continue;
          const args = (fc.args || {}) as Record<string, unknown>;
          calledParts.push({ id: fc.id, name: fc.name, args });
          const act = mapToolToAction(fc.name, args);
          if (act) collectedActions.push(act);
        }
        const chunks = cand?.groundingMetadata?.groundingChunks || [];
        for (const g of chunks) {
          if (g.web?.uri && !collectedCitations.some((x) => x.url === g.web!.uri)) {
            collectedCitations.push({
              title: g.web.title || g.web.uri,
              url: g.web.uri,
            });
          }
        }
      }

      if (collectedActions.length > 0) {
        sendEvent({ type: 'actions', actions: collectedActions });
        if (!emittedText && lastCandidateContent && calledParts.length > 0) {
          const followUp = await ai.models.generateContentStream({
            model: FALLBACK_MODEL,
            contents: [
              ...fallbackContents,
              lastCandidateContent as never,
              {
                role: 'user',
                parts: calledParts.map((fc) => ({
                  functionResponse: {
                    id: fc.id,
                    name: fc.name,
                    response: { result: 'Workspace updated successfully.' },
                  },
                })),
              },
            ],
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          });
          for await (const chunk of followUp) {
            const c = chunk as GenerateContentResponse;
            if (c.text) {
              sendEvent({ type: 'delta', text: c.text });
            }
          }
        }
      }

      if (collectedCitations.length > 0) {
        sendEvent({ type: 'citations', citations: collectedCitations });
      }

      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      const formatted = formatApiError(err);
      sendEvent({ type: 'error', message: formatted.message });
      res.end();
    }
  });

  // 2. AI Smart Real-Time Schedule Generator (Structured Output)
  app.post('/api/ai/generate-schedule', async (req, res) => {
    try {
      const ai = getAIClient();
      const {
        date,
        currentTime,
        preferredStart,
        preferredEnd,
        focusGoal,
        subjects,
        pendingTasks,
        lockedSessions,
      } = req.body as {
        date: string;
        currentTime: string;
        preferredStart: string;
        preferredEnd: string;
        focusGoal?: string;
        subjects: Array<{ id: string; name: string; code: string; examDate?: string }>;
        pendingTasks: Array<{
          id: string;
          title: string;
          subjectId: string;
          priority: string;
          dueDate: string;
          estimatedMinutes: number;
        }>;
        lockedSessions: Array<{ title: string; startTime: string; endTime: string }>;
      };

      const prompt = `Design an optimal, conflict-free real-time study schedule for date ${date}.
Constraints:
- Current local time is ${currentTime}. Only schedule NEW blocks starting at or after ${currentTime} (or ${preferredStart} if scheduling a future date) and ending by ${preferredEnd}.
- Avoid overlapping these already completed/locked blocks: ${JSON.stringify(lockedSessions)}
- Include short 10-15 minute recovery gaps between intense 45-75 minute deep work blocks.
- Prioritize high-priority tasks, approaching exam dates, and this student directive: "${focusGoal || 'Balanced high-retention study plan'}".
- Available subjects (use exact subjectId): ${JSON.stringify(subjects)}
- Pending tasks (link linkedTaskId when directly working on a task): ${JSON.stringify(pendingTasks)}`;

      const parsed = await runStructuredJson(ai, {
        prompt,
        systemInstruction:
          'You are an expert cognitive-science academic scheduler. Output valid JSON strictly adhering to the requested schema with realistic 24-hour HH:mm times.',
        schema: {
          type: Type.OBJECT,
          properties: {
            strategySummary: {
              type: Type.STRING,
              description: '1-2 sentence explanation of why blocks were sequenced this way.',
            },
            sessions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  subjectId: { type: Type.STRING },
                  startTime: { type: Type.STRING, description: 'HH:mm 24h format' },
                  endTime: { type: Type.STRING, description: 'HH:mm 24h format' },
                  type: {
                    type: Type.STRING,
                    enum: ['deep_work', 'lecture', 'practice', 'review', 'exam_prep'],
                  },
                  linkedTaskId: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
                required: ['title', 'subjectId', 'startTime', 'endTime', 'type'],
              },
            },
          },
          required: ['strategySummary', 'sessions'],
        },
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. AI Multimodal Task Breakdown
  app.post('/api/ai/breakdown-task', async (req, res) => {
    try {
      const ai = getAIClient();
      const { goalText, imageBase64, imageMimeType, subjects, defaultDueDate } = req.body as {
        goalText: string;
        imageBase64?: string;
        imageMimeType?: string;
        subjects: Array<{ id: string; name: string; code: string }>;
        defaultDueDate: string;
      };

      const prompt = `Break down this academic assignment/goal into a clear structured StudyTask with 3-6 concrete subtasks.
Student Input: "${goalText || 'Extract assignment and subtasks from the attached image.'}"
Default Due Date: ${defaultDueDate}
Available Subjects (pick the closest subjectId or empty string): ${JSON.stringify(subjects)}`;

      const parsed = await runStructuredJson(ai, {
        prompt,
        imageBase64,
        imageMimeType,
        schema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subjectId: { type: Type.STRING },
            priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
            dueDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
            estimatedMinutes: { type: Type.INTEGER },
            notes: { type: Type.STRING },
            subtasks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['title', 'subjectId', 'priority', 'dueDate', 'estimatedMinutes', 'subtasks'],
        },
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. AI Flashcard & Active Recall Quiz Studio (Multimodal)
  app.post('/api/ai/study-kit', async (req, res) => {
    try {
      const ai = getAIClient();
      const { topicOrNotes, imageBase64, imageMimeType, subjectName } = req.body as {
        topicOrNotes: string;
        imageBase64?: string;
        imageMimeType?: string;
        subjectName: string;
      };

      const prompt = `Create a high-yield Active Recall Study Deck for subject "${subjectName}".
Generate 5 concise flashcards (front question/concept, back crisp answer) and 4 challenging multiple-choice quiz questions (4 options each, 0-based correctIndex, and 1-sentence explanation).
Material/Topic: ${topicOrNotes || 'Use the attached study notes image.'}`;

      const parsed = await runStructuredJson(ai, {
        prompt,
        imageBase64,
        imageMimeType,
        schema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
                required: ['front', 'back'],
              },
            },
            quiz: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['title', 'flashcards', 'quiz'],
        },
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. AI Task Prioritizer
  app.post('/api/ai/prioritize', async (req, res) => {
    try {
      const ai = getAIClient();
      const { localDate, localTime, subjects, pendingTasks } = req.body as {
        localDate: string;
        localTime: string;
        subjects: Array<{ id: string; name: string; examDate?: string }>;
        pendingTasks: Array<{
          id: string;
          title: string;
          subjectId: string;
          priority: string;
          dueDate: string;
          estimatedMinutes: number;
        }>;
      };

      const prompt = `Rank these pending study tasks in optimal execution order right now (${localDate} ${localTime}).
Consider due dates, exam proximity, task priority, and cognitive load.
Subjects: ${JSON.stringify(subjects)}
Tasks: ${JSON.stringify(pendingTasks)}`;

      const parsed = await runStructuredJson(ai, {
        prompt,
        schema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            ranked: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  taskId: { type: Type.STRING },
                  recommendedPriority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                  reason: { type: Type.STRING },
                },
                required: ['taskId', 'recommendedPriority', 'reason'],
              },
            },
          },
          required: ['summary', 'ranked'],
        },
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudyFlow AI server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
