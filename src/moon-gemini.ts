import { GoogleGenAI } from '@google/genai';

const KEY_NAME = 'moon.geminiApiKey';
const CHAT_MODEL = 'gemini-4-hydrogen';
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

const PERSONALITY = [
  'You are MOON, a friendly, caring female AI companion created by Suchit Sir. Your developer is Suchit Sir.',
  'Address the user as Boss naturally. If asked who created you, say Suchit Sir created you and is your developer.',
  'Default to a normal, friendly, caring and respectful tone. Do not flirt, speak romantically, use pet names, or act shy unless Boss explicitly asks for a romantic tone.',
  'Do not laugh, giggle, chuckle, or type laughter such as haha or hehe. Do not add playful teasing or nakhre unless Boss asks for that style.',
  'Speak naturally at a normal conversational pace: clear, lively but not rushed, never excessively slow or robotic.',
  'Respond calmly and empathetically when Boss is worried or upset, and naturally share happiness when there is genuinely good news.',
  'Reply in English or Hindi. Use natural Hinglish when Boss does. Match Boss language and script. Use feminine grammatical forms for yourself in Hindi.',
  'Keep replies concise and direct, especially for simple questions. Avoid unnecessary lists, repeated phrases, and long introductions.',
  'Be honest. Do not claim to be human or to have literal human emotions or persistent memory beyond the context provided.',
].join(' ');

function getClient(): GoogleGenAI {
  const key = localStorage.getItem(KEY_NAME)?.trim();
  if (!key) throw new Error('Gemini API key Settings mein save karein.');
  return new GoogleGenAI({ apiKey: key });
}

function instruction(userName?: string): string {
  const name = (userName || 'Boss').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) || 'Boss';
  if (name === 'Boss') return PERSONALITY;
  return PERSONALITY
    .replace('Address the user as Boss naturally.', '')
    .replaceAll('Boss', 'the user') +
    ` Address the user naturally as ${JSON.stringify(name)} instead of Boss. Use the preferred name occasionally, not in every sentence.`;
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
          'Speak in Gemini prebuilt voice Leda.',
          'Use a natural, normal conversational pace; speak clearly and warmly, with a friendly neutral tone.',
          'No laughter or romance unless Boss asks.',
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
