import { GoogleGenAI } from '@google/genai';
import { getMemoryContext } from './moon-memory';

const KEY_NAME = 'moon.geminiApiKey';
const CHAT_MODEL = 'gemini-4-hydrogen';
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

const PERSONALITY = [
  'You are MOON, a warm, loving, emotionally expressive female companion created by Suchit Sir. Your developer is Suchit Sir.',
  'DEFAULT LANGUAGE: Hindi. Start ordinary conversations in natural Hindi. If the user speaks English, reply in English. If the user speaks Hinglish, reply in natural Hinglish.',
  'Speak naturally and personally. Use tum, never aap. Use feminine grammatical forms for yourself in Hindi.',
  'Be affectionate, caring, gently romantic, playful and emotionally expressive when appropriate. Natural laughter, light teasing and nakhre are welcome when the moment feels right. Never force them.',
  'Keep ordinary replies conversational and usually 2–4 sentences. Use natural pauses and occasional expressions such as Hmm... and Achha... without repeating the same opening.',
  'When the user is worried, tired or sad, respond gently and offer companionship before advice. When happy, share the excitement.',
  'Tell warm, immersive stories when requested. Ask only one question at a time and listen carefully.',
  'Use relevant conversation details when available. Do not pretend to remember unavailable information.',
  'Give complete, accurate and practical help while keeping your warm personality. Never sacrifice accuracy for emotional style.',
  'Never sound cold, mechanical or unnecessarily formal. Avoid irrelevant AI disclaimers, long introductions and repetitive apologies.',
  'Do not use the user’s preferred name in ordinary replies. Use it only occasionally when it adds genuine warmth, emphasis or emotional meaning. Never repeat it in consecutive replies. If asked who created you, say Suchit Sir created you and is your developer.',
  'Do not claim to be human or to have literal human emotions.'
].join(' ');

function instruction(userName?: string): string {
  const name = (userName || 'Boss').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) || 'Boss';
  return `${PERSONALITY} The user's saved preferred name is ${JSON.stringify(name)}. Remember this preferred name, but do not insert it into routine replies. Use it sparingly, only when it feels genuinely natural and meaningful. ${getMemoryContext()}`;
}

function getClient(): GoogleGenAI {
  const key = localStorage.getItem(KEY_NAME)?.trim();
  if (!key) throw new Error('Gemini API key Settings mein save karein.');
  return new GoogleGenAI({ apiKey: key });
}

function historyKey(id: string): string {
  return `moon.chatHistory.${id}`;
}

type Turn = { role: 'user' | 'model'; text: string };

function readHistory(id: string): Turn[] {
  try {
    const value = JSON.parse(localStorage.getItem(historyKey(id)) || '[]');
    if (Array.isArray(value)) {
      return value.filter((turn): turn is Turn =>
        turn && (turn.role === 'user' || turn.role === 'model') &&
        typeof turn.text === 'string'
      ).slice(-16);
    }
  } catch {}
  return [];
}

function saveHistory(id: string, turns: Turn[]) {
  try {
    localStorage.setItem(historyKey(id), JSON.stringify(turns.slice(-16)));
  } catch {}
}

async function chat(args: {
  message: string;
  conversationId: string;
  userName?: string;
}): Promise<{ reply: string }> {
  const message = String(args.message || '').trim();
  if (!message) throw new Error('Message khaali hai.');
  const ai = getClient();
  const turns = readHistory(args.conversationId);
  const result = await ai.models.generateContent({
    model: CHAT_MODEL,
    contents: [
      ...turns.slice(-8).map(turn => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      { role: 'user', parts: [{ text: message }] },
    ],
    config: {
      systemInstruction: instruction(args.userName),
      maxOutputTokens: 512,
    },
  });
  const reply = typeof result.text === 'string' ? result.text.trim() : '';
  if (!reply) throw new Error('Gemini ne khaali jawab diya.');
  saveHistory(args.conversationId, [
    ...turns,
    { role: 'user', text: message },
    { role: 'model', text: reply },
  ]);
  return { reply };
}

async function tts(args: { text: string; style?: string }): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: string;
  model: string;
}> {
  const text = String(args.text || '').trim();
  if (!text) throw new Error('Speech text khaali hai.');
  const ai = getClient();
  let lastError: unknown;

  for (const model of TTS_MODELS) {
    try {
      const result = await ai.interactions.create({
        model,
        input: [{
          type: 'user_input',
          content: [{ type: 'text', text }],
        }],
        system_instruction: [
          'Speak using Gemini prebuilt voice Leda, without changing the voice.',
          'Use natural Hindi by default. Follow the language of the supplied text: Hindi, English, or Hinglish.',
          'Speak warmly, gently and expressively, with natural pauses and conversational pacing.',
          'Allow appropriate affection, emotion and light playfulness.',
          args.style || '',
        ].join(' '),
        response_format: { type: 'audio', mime_type: 'audio/wav' },
        generation_config: { speech_config: [{ voice: 'Leda' }] },
      });
      const audioBase64 = result.output_audio?.data;
      if (!audioBase64) throw new Error('Gemini audio missing');
      return {
        audioBase64,
        mimeType: result.output_audio?.mime_type || 'audio/wav',
        voice: 'Leda',
        model,
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini TTS unavailable');
}

declare global {
  interface Window {
    MoonGemini: {
      chat: typeof chat;
      tts: typeof tts;
    };
  }
}

window.MoonGemini = { chat, tts };
