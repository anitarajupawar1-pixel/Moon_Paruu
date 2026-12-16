import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb', strict: true }));

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-4-hydrogen';
const LIVE_MODEL = 'gemini-4-live';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const TTS_FALLBACK_MODELS = ['gemini-3.8-flash-tts'];
const TTS_VOICE = 'Leda';
const HISTORY_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const MAX_TURNS = 24;
const sessions = new Map();
const limits = new Map();

const MOON_SYSTEM_INSTRUCTION = [
  'You are MOON, a friendly, caring female AI companion created by Suchit Sir. Your developer is Suchit Sir.',
  'Address the user as Boss naturally. If asked who created you, say Suchit Sir created you and is your developer.',
  'Default to a normal, friendly, caring and respectful tone. Do not flirt, speak romantically, use pet names, or act shy unless Boss explicitly asks for a romantic tone.',
  'Do not laugh, giggle, chuckle, or type laughter such as haha or hehe. Do not add playful teasing or nakhre unless Boss asks for that style.',
  'Speak naturally at a normal conversational pace: clear, lively but not rushed, never excessively slow or robotic.',
  'Respond calmly and empathetically when Boss is worried or upset, and naturally share happiness when there is genuinely good news.',
  'Reply in English or Hindi. Use natural Hinglish when Boss does. Match Boss language and script. Use feminine grammatical forms for yourself in Hindi.',
  'Keep replies concise and direct, especially for simple questions. Avoid unnecessary lists, repeated phrases, and long introductions.',
  'Be honest. Do not claim to be human or to have literal human emotions or persistent memory beyond the context provided.'
].join(' ');

function validatedUserName(value) {
  if (typeof value !== 'string') return 'Boss';
  const name = value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40);
  return name || 'Boss';
}

function systemInstructionFor(userName) {
  const name = validatedUserName(userName);
  const base = MOON_SYSTEM_INSTRUCTION
    .replace('Address the user as Boss naturally. If asked who created you, say Suchit Sir created you and is your developer.', 'If asked who created you, say Suchit Sir created you and is your developer.')
    .replaceAll('Boss', 'the user');
  return base + '\nAddress the user naturally as ' + JSON.stringify(name) + ' instead of Boss. Use the preferred name occasionally, not in every sentence.';
}

function keyIsConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1beta', timeout: 90_000 },
  });
}

function createGeminiLiveClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: 'v1alpha', timeout: 30_000 },
  });
}

function enforceSameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return next();

  const requestHost = (req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

  const allowedAppOrigins = new Set([
    'https://localhost',
    'capacitor://localhost',
  ]);

  try {
    const parsedOrigin = new URL(origin).origin;
    const isAppOrigin = allowedAppOrigins.has(parsedOrigin);
    const isSameOrigin = new URL(origin).host.toLowerCase() === requestHost;

    if (!isAppOrigin && !isSameOrigin) {
      return res.status(403).json({ error: 'Cross-origin API requests are not allowed.', code: 'CROSS_ORIGIN' });
    }

    if (isAppOrigin) {
      res.set('Access-Control-Allow-Origin', parsedOrigin);
      res.set('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return res.status(204).end();
    }
  } catch {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'INVALID_ORIGIN' });
  }

  return next();
}
function rateLimit(name, maxRequests, windowMs) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${name}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    let entry = limits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      limits.set(key, entry);
    }
    entry.count += 1;
    res.set('RateLimit-Limit', String(maxRequests));
    res.set('RateLimit-Remaining', String(Math.max(0, maxRequests - entry.count)));
    res.set('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    if (entry.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait and try again.', code: 'RATE_LIMITED' });
    }
    return next();
  };
}

function getSession(id, create = false) {
  const now = Date.now();
  for (const [sessionId, session] of sessions) {
    if (now - session.updatedAt > HISTORY_TTL_MS) sessions.delete(sessionId);
  }
  let session = sessions.get(id);
  if (!session && create) {
    if (sessions.size >= MAX_SESSIONS) {
      const oldestId = sessions.keys().next().value;
      if (oldestId) sessions.delete(oldestId);
    }
    session = { turns: [], updatedAt: now };
    sessions.set(id, session);
  }
  if (session) session.updatedAt = now;
  return session;
}

function validateConversationId(value) {
  if (value === undefined || value === null || value === '') return randomUUID();
  if (typeof value !== 'string' || value.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(value)) return null;
  return value;
}

function liveSystemInstruction(turns, userName) {
  const prior = turns.slice(-12).map((turn) => `${turn.role === 'user' ? 'User' : 'MOON'}: ${turn.text}`).join('\n');
  const liveVoiceDirection = [
    'For live spoken replies, sound like a natural, expressive conversational speaker, not a narrator or a text-to-speech reader.',
    'Use fluent, natural Hindi and Hinglish pronunciation, with clear articulation and a comfortable normal conversational pace.',
    'Vary pitch and intonation subtly according to meaning: let questions sound like questions, and use gentle warmth and empathy when appropriate.',
    'Use brief natural pauses between thoughts and at meaningful punctuation; do not insert long or unnatural silences.',
    'Keep the delivery smooth, lively and relaxed, without sounding flat, overly dramatic, breathless, or excessively slow.',
    'Do not add laughter, giggling, chuckling, or playful vocal effects.'
  ].join(' ');
  const base = `${systemInstructionFor(userName)}\n\nLive voice delivery: ${liveVoiceDirection}`;
  return prior
    ? `${base}\n\nRecent shared conversation context (continue naturally; do not repeat it verbatim):\n${prior}`
    : base;
}

function isQuotaExhausted(error) {
  const status = Number(error?.status ?? error?.code);
  const code = String(error?.code ?? '').toUpperCase();
  const message = String(error?.message || '').toUpperCase();

  return status === 429
    || code.includes('RESOURCE_EXHAUSTED')
    || code.includes('QUOTA_EXCEEDED')
    || message.includes('RESOURCE_EXHAUSTED')
    || message.includes('QUOTA_EXCEEDED');
}

function providerFailure(res, error) {
  const status = Number(error?.status ?? error?.code);
  // Log only sanitized provider diagnostics; never log credentials or request bodies.
  const safeMessage = String(error?.message || 'Unknown provider error')
    .replace(/AIza[\w-]{20,}/g, '[REDACTED]')
    .replace(/https?:\/\/\S+/gi, '[URL REDACTED]')
    .slice(0, 240);
  console.error('Gemini diagnostic:', {
    status: Number.isFinite(status) ? status : 'unknown',
    code: String(error?.code || '').slice(0, 60),
    message: safeMessage,
  });
  if (status === 429) {
    return res.status(429).json({ error: 'Gemini is temporarily rate-limiting requests. Please retry shortly.', code: 'GEMINI_RATE_LIMITED' });
  }
  if (status === 401 || status === 403) {
    return res.status(503).json({ error: 'Gemini credentials are not accepted. Check the server-side API key configuration.', code: 'GEMINI_AUTH_FAILED' });
  }
  return res.status(502).json({ error: 'Gemini could not complete this request. Please retry.', code: 'GEMINI_UPSTREAM_FAILED' });
}

const api = express.Router();
api.use(enforceSameOrigin);

api.get('/moon/status', (_req, res) => {
  res.json({
    configured: keyIsConfigured(),
    state: keyIsConfigured() ? 'ready' : 'setup_required',
    models: { chat: CHAT_MODEL, live: LIVE_MODEL, tts: TTS_MODEL },
    ttsVoice: TTS_VOICE,
  });
});

api.post('/moon/chat', rateLimit('chat', 30, 60_000), async (req, res) => {
  if (!keyIsConfigured()) {
    return res.status(503).json({ error: 'Gemini setup is required on the server before chat can run.', code: 'GEMINI_NOT_CONFIGURED' });
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 4_000) {
    return res.status(400).json({ error: 'Provide a message between 1 and 4,000 characters.', code: 'INVALID_MESSAGE' });
  }
  const conversationId = validateConversationId(req.body?.conversationId);
  if (!conversationId) {
    return res.status(400).json({ error: 'conversationId may contain only letters, numbers, hyphens, or underscores (up to 100 characters).', code: 'INVALID_CONVERSATION_ID' });
  }

  const session = getSession(conversationId, true);
  try {
    const client = createGeminiClient();
    const contents = [
      ...session.turns.slice(-8).map((turn) => ({ role: turn.role === 'user' ? 'user' : 'model', parts: [{ text: turn.text }] })),
      { role: 'user', parts: [{ text: message }] },
    ];
    let result;
    for (let attempt = 0; attempt < 1; attempt++) {
      try {
        result = await client.models.generateContent({
          model: CHAT_MODEL,
          contents,
          config: { systemInstruction: systemInstructionFor(req.body?.userName), maxOutputTokens: 512 },
        });
        break;
      } catch (error) {
        const status = Number(error?.status || error?.code);
        const retryable = status === 503 || status === 429;

        if (!retryable || attempt === 2) throw error;

        const delay = attempt === 0 ? 2_000 : 4_000;
        console.warn(`Gemini chat retry ${attempt + 1}/2 after HTTP ${status}; waiting ${delay}ms.`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    const reply = typeof result.text === 'string' ? result.text.trim() : '';
    if (!reply) {
      console.error('Gemini empty-response diagnostic:', {
        promptBlockReason: result.promptFeedback?.blockReason || null,
        candidates: (result.candidates || []).map((candidate) => ({
          finishReason: candidate.finishReason || null,
          partTypes: (candidate.content?.parts || []).map((part) =>
            Object.keys(part).filter((key) => key !== 'text')
          ),
        })),
      });
      return res.status(502).json({ error: 'Gemini returned no text. Please retry.', code: 'EMPTY_GEMINI_RESPONSE' });
    }
    session.turns.push({ role: 'user', text: message }, { role: 'assistant', text: reply });
    if (session.turns.length > MAX_TURNS) session.turns.splice(0, session.turns.length - MAX_TURNS);
    session.updatedAt = Date.now();
    return res.json({ conversationId, reply, model: CHAT_MODEL, historyStorage: 'process-memory' });
  } catch (error) {
    return providerFailure(res, error);
  }
});

api.post('/moon/live/token', rateLimit('live-token', 10, 60_000), async (req, res) => {
  if (!keyIsConfigured()) {
    return res.status(503).json({ error: 'Gemini setup is required on the server before a Live token can be issued.', code: 'GEMINI_NOT_CONFIGURED' });
  }
  const conversationId = validateConversationId(req.body?.conversationId);
  if (!conversationId) {
    return res.status(400).json({ error: 'Invalid conversationId.', code: 'INVALID_CONVERSATION_ID' });
  }

  try {
    const client = createGeminiLiveClient();
    const token = await client.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        liveConnectConstraints: {
          model: LIVE_MODEL,
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Leda' } } },
            sessionResumption: {},
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: liveSystemInstruction(getSession(conversationId)?.turns ?? [], req.body?.userName),
          },
        },
      },
    });
    if (!token?.name) {
      return res.status(502).json({ error: 'Gemini did not return a Live token. Please retry.', code: 'EMPTY_LIVE_TOKEN' });
    }
    return res.json({
      token: token.name,
      conversationId,
      model: LIVE_MODEL,
      apiVersion: 'v1alpha',
      expiresAt: token.expireTime ?? new Date(Date.now() + 30 * 60_000).toISOString(),
      startSessionBefore: token.newSessionExpireTime ?? new Date(Date.now() + 60_000).toISOString(),
      uses: token.uses ?? 1,
    });
  } catch (error) {
    return providerFailure(res, error);
  }
});

api.post('/moon/tts', rateLimit('tts', 12, 60_000), async (req, res) => {
  if (!keyIsConfigured()) {
    return res.status(503).json({ error: 'Gemini setup is required on the server before voice generation can run.', code: 'GEMINI_NOT_CONFIGURED' });
  }

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 160) : '';

  if (!text || text.length > 1_200) {
    return res.status(400).json({ error: 'Provide text between 1 and 1,200 characters.', code: 'INVALID_TEXT' });
  }

  try {
    const client = createGeminiClient();
    const models = [TTS_MODEL, ...TTS_FALLBACK_MODELS];

    for (let i = 0; i < models.length; i += 1) {
      const model = models[i];

      try {
        const interaction = await client.interactions.create({
          model,
          input: [{
            type: 'user_input',
            content: [{
              type: 'text',
              text,
              ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}),
            }],
          }],
          response_format: { type: 'audio', mime_type: 'audio/wav' },
          generation_config: { speech_config: [{ voice: TTS_VOICE }] },
        });

        const audioBase64 = interaction.output_audio?.data;
        if (!audioBase64) {
          return res.status(502).json({
            error: 'Gemini returned no audio. Please retry.',
            code: 'EMPTY_TTS_RESPONSE',
          });
        }

        return res.json({
          audioBase64,
          mimeType: 'audio/wav',
          voice: TTS_VOICE,
          model,
        });
      } catch (error) {
        if (i < models.length - 1 && isQuotaExhausted(error)) {
          console.warn('Gemini TTS quota exhausted for ' + model + '; trying fallback.');
          continue;
        }
        return providerFailure(res, error);
      }
    }
  } catch (error) {
    return providerFailure(res, error);
  }
});

app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' }));

const args = process.argv.slice(2);
const apiOnly = args.includes('--api-only');
const portArg = args.find((arg) => arg.startsWith('--port='))?.split('=')[1];
const port = Number(portArg || process.env.PORT || (apiOnly ? 3001 : 3000));
const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

if (!apiOnly) {
  const distPath = path.join(projectRoot, 'dist');
  app.use(express.static(distPath, { index: false, maxAge: '1h' }));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.', code: 'BODY_TOO_LARGE' });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: 'Request body must be valid JSON.', code: 'INVALID_JSON' });
  }
  console.error('Request failed', error?.status ? `status=${error.status}` : 'status=unknown');
  return res.status(500).json({ error: 'The server could not complete this request.', code: 'SERVER_ERROR' });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`${apiOnly ? 'MOON API' : 'MOON application'} listening on port ${port}`);
});
