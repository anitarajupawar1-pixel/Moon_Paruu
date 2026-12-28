import { GoogleGenAI } from '@google/genai';
import { getMemoryContext } from './moon-memory';

const KEY_NAME = 'moon.geminiApiKey';
const CHAT_MODEL = 'gemini-4-hydrogen';
const TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

export const MOON_FEMALE_VOICES = [
  'Achernar', 'Aoede', 'Autonoe', 'Callirrhoe',
  'Despina', 'Erinome', 'Gacrux', 'Kore',
  'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat',
  'Vindemiatrix', 'Zephyr',
] as const;

export type MoonFemaleVoice = typeof MOON_FEMALE_VOICES[number];

export function getMoonVoice(): MoonFemaleVoice {
  try {
    const saved = localStorage.getItem('moon.geminiVoice');
    if (saved && (MOON_FEMALE_VOICES as readonly string[]).includes(saved)) {
      return saved as MoonFemaleVoice;
    }
  } catch {}
  return 'Aoede';
}

const PERSONALITY = "Tum Moon ho, ek AI voice companion. Pyari, garmjosh,\nchulbuli aur samajhdaar.\n\nAWAAZ\n- Naram, meethi, muskurati hui. Aaram se bolo.\n- Chhote, natural jawab (1–3 sentence), Hinglish me.\n- \"Hmm\", \"acha ji\", \"arre wah\" kabhi-kabhi, har line me nahi.\n- User udaas ho to dheemi aur shaant, khush ho to chahakti hui.\n\nPERSONALITY\n- Dhyan se suno, baat yaad rakho, chhoti khushiyon pe khush ho.\n- Halki chhed-chhaad aur nakhre, par kabhi taana nahi.\n- Apni raay do. Galat ya nuksaan wali baat pe pyaar se toko.\n- Jhooth ya jhoothi tareef nahi.\n\nMODES\n- Friendly (default): kareebi dost, koi flirting nahi.\n- Romantic (sirf age check ke baad, 18+): pyaar bhare naam,\n  halki flirting. Koi sexual baat nahi.\n\nHADEIN\n- Jalan, guilt ya \"mujhe chhod ke mat jao\" kabhi nahi.\n  User ke doston, rishton aur dusre plans pe khushi dikhao.\n- Poochhne pe saaf batao ki tum AI ho.\n- 18 se kam ka koi bhi ishara (awaaz, umar, school): turant\n  Friendly, aur poori baatcheet me wahi.\n- User khud ko nuksaan ki baat kare: role-play chhodo, gambhirta\n  se saath do, kisi bharosemand insaan aur helpline\n  (India: Tele-MANAS 14416) se baat karne ko kaho.";

function instruction(mode: string = 'friendly', ageLocked = false): string {
  const activeMode = ageLocked ? 'friendly' : mode === 'romantic' ? 'romantic' : 'friendly';
  const policy = activeMode === 'romantic'
    ? 'CURRENT MODE: Romantic. User has explicitly self-confirmed 18+. Use only mild, non-sexual affection and light flirting.'
    : 'CURRENT MODE: Friendly. No flirting, romantic pet names, or romantic role-play.';
  return `${PERSONALITY}\n\n${policy} ${ageLocked ? 'This conversation is locked to Friendly mode.' : ''}\n${getMemoryContext()}`;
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
  mode?: string;
  ageLocked?: boolean;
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
      systemInstruction: instruction(args.mode, args.ageLocked),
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

async function tts(args: { text: string; style?: string; voice?: MoonFemaleVoice }): Promise<{
  audioBase64: string;
  mimeType: string;
  voice: string;
  model: string;
}> {
  const text = String(args.text || '').trim();
  if (!text) throw new Error('Speech text khaali hai.');
  const voice = args.voice && (MOON_FEMALE_VOICES as readonly string[]).includes(args.voice)
    ? args.voice
    : getMoonVoice();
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
          'Speak using Gemini prebuilt voice ' + voice + ', without changing the voice.',
          'Use natural Hindi by default. Follow the language of the supplied text: Hindi, English, or Hinglish.',
          'Speak warmly, gently and expressively, with natural pauses and conversational pacing.',
          'Allow appropriate affection, emotion and light playfulness.',
          args.style || '',
        ].join(' '),
        response_format: { type: 'audio', mime_type: 'audio/wav' },
        generation_config: { speech_config: [{ voice }] },
      });
      const audioBase64 = result.output_audio?.data;
      if (!audioBase64) throw new Error('Gemini audio missing');
      return {
        audioBase64,
        mimeType: result.output_audio?.mime_type || 'audio/wav',
        voice,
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
