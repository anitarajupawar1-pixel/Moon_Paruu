import { GoogleGenAI, Modality } from '@google/genai';
import { getMemoryContext } from './moon-memory';

type LiveOptions = {
  conversationId: string;
  userName?: string;
  onStatus?: (status: string) => void;
  onError?: (message: string) => void;
  onTranscript?: (text: string, speaker: 'user' | 'moon') => void;
};

let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
let stream: MediaStream | null = null;
let inputContext: AudioContext | null = null;
let outputContext: AudioContext | null = null;
let processor: ScriptProcessorNode | null = null;
let source: MediaStreamAudioSourceNode | null = null;
let nextPlayTime = 0;
let stopped = true;
let generation = 0;

function floatTo16BitPCM(input: Float32Array): Uint8Array {
  const output = new Uint8Array(input.length * 2);
  const view = new DataView(output.buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  return output;
}

function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const length = Math.floor(input.length / ratio);
  const output = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const fraction = position - left;
    output[i] = input[left] * (1 - fraction) + input[right] * fraction;
  }
  return output;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function stopPlayback() {
  if (!outputContext) return;
  nextPlayTime = outputContext.currentTime;
}

async function cleanup() {
  stopped = true;
  generation++;
  try { processor?.disconnect(); } catch {}
  try { source?.disconnect(); } catch {}
  processor = null;
  source = null;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  try { await session?.close(); } catch {}
  session = null;
  try { await inputContext?.close(); } catch {}
  try { await outputContext?.close(); } catch {}
  inputContext = null;
  outputContext = null;
  nextPlayTime = 0;
}

async function start(options: LiveOptions) {
  await cleanup();
  stopped = false;
  const myGeneration = generation;

  try {
    options.onStatus?.('MOON se connect ho rahi hai');

    const apiKey = localStorage.getItem('moon.geminiApiKey')?.trim();
    if (!apiKey) throw new Error('Gemini API key Settings mein save karein.');
    if (stopped || generation !== myGeneration) return;

    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (stopped || generation !== myGeneration) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
      return;
    }

    inputContext = new AudioContext();
    outputContext = new AudioContext();
    await inputContext.resume();
    await outputContext.resume();

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1alpha' },
    });

    session = await ai.live.connect({
      model: 'gemini-4-live',
      config: {
        systemInstruction: `You are MOON, a warm, loving, emotionally expressive female companion created by Suchit Sir. Your developer is Suchit Sir. The user's saved preferred name is ${JSON.stringify((options.userName || 'Boss').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) || 'Boss')}. Remember the preferred name, but do not use it in ordinary replies. Use it only occasionally when it adds genuine warmth or emotional meaning. Never repeat it in consecutive replies. DEFAULT LANGUAGE: Hindi. Start ordinary conversations in natural Hindi. If the user speaks English, reply in English. If the user speaks Hinglish, reply in natural Hinglish. Use tum, never aap, and use feminine grammatical forms for yourself in Hindi. Be affectionate, caring, gently romantic, playful and emotionally expressive when appropriate. Natural laughter, light teasing and nakhre are welcome when the moment feels right; never force them. Keep ordinary replies concise, usually 2–4 sentences. Use natural pauses and occasional expressions like Hmm... or Achha... When the user is worried or sad, be gentle and offer companionship before advice. Tell warm, expressive stories when requested. Ask one question at a time. Give complete, accurate practical help while remaining warm and honest. Never sound cold or robotic. Do not claim to be human or to have literal human emotions. If asked who created you, say Suchit Sir created you and is your developer. Keep Gemini prebuilt voice Leda unchanged. ${getMemoryContext()}`,
        responseModalities: [Modality.AUDIO],
        realtimeInputConfig: {
          automaticActivityDetection: {
            silenceDurationMs: 500,
          },
        },
        sessionResumption: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Leda' },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
      callbacks: {
        onopen: () => {
          if (!stopped && generation === myGeneration) {
            options.onStatus?.('Sun rahi hai');
          }
        },
        onmessage: message => {
          if (stopped || generation !== myGeneration) return;
          const content = message.serverContent;

          if (content?.interrupted) {
            stopPlayback();
            options.onStatus?.('Sun rahi hai');
          }

          if (content?.inputTranscription?.text) {
            options.onTranscript?.(content.inputTranscription.text, 'user');
          }
          if (content?.outputTranscription?.text) {
            options.onTranscript?.(content.outputTranscription.text, 'moon');
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            const data = part.inlineData?.data;
            if (!data || !outputContext) continue;

            const raw = atob(data);
            const pcm = new Int16Array(raw.length / 2);
            for (let i = 0; i < pcm.length; i++) {
              const lo = raw.charCodeAt(i * 2);
              const hi = raw.charCodeAt(i * 2 + 1);
              let value = (hi << 8) | lo;
              if (value >= 32768) value -= 65536;
              pcm[i] = value;
            }

            const audioBuffer = outputContext.createBuffer(1, pcm.length, 24000);
            const channel = audioBuffer.getChannelData(0);
            for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;

            const audioSource = outputContext.createBufferSource();
            audioSource.buffer = audioBuffer;
            audioSource.connect(outputContext.destination);

            const startAt = Math.max(outputContext.currentTime + 0.03, nextPlayTime);
            audioSource.start(startAt);
            nextPlayTime = startAt + audioBuffer.duration;
            options.onStatus?.('Bol rahi hai');
            audioSource.onended = () => {
              if (!stopped && generation === myGeneration &&
                  outputContext && outputContext.currentTime >= nextPlayTime - 0.04) {
                options.onStatus?.('Sun rahi hai');
              }
            };
          }

          if (content?.turnComplete && !content.modelTurn?.parts?.some(p => p.inlineData?.data)) {
            options.onStatus?.('Sun rahi hai');
          }
        },
        onerror: event => {
          if (!stopped && generation === myGeneration) {
            options.onError?.(event.message || 'Gemini Live connection error');
          }
        },
        onclose: () => {
          if (!stopped && generation === myGeneration) {
            options.onError?.('Gemini Live connection band ho gaya');
          }
        },
      },
    });

    if (stopped || generation !== myGeneration) {
      await session?.close();
      session = null;
      return;
    }

    source = inputContext.createMediaStreamSource(stream);
    processor = inputContext.createScriptProcessor(4096, 1, 1);
    source.connect(processor);
    processor.connect(inputContext.destination);

    processor.onaudioprocess = event => {
      if (stopped || generation !== myGeneration || !session) return;
      const input = event.inputBuffer.getChannelData(0);
      const samples = resample(input, inputContext!.sampleRate, 16000);
      const bytes = floatTo16BitPCM(samples);
      const data = toBase64(bytes);
      session.sendRealtimeInput({
        audio: { data, mimeType: 'audio/pcm;rate=16000' },
      });
    };

    options.onStatus?.('Sun rahi hai');
  } catch (error) {
    if (!stopped && generation === myGeneration) {
      const message = error instanceof Error ? error.message : String(error);
      options.onError?.(message);
    }
    await cleanup();
  }
}

async function stop() {
  await cleanup();
}

declare global {
  interface Window {
    MoonLiveAudio: {
      start: (options: LiveOptions) => Promise<void>;
      stop: () => Promise<void>;
    };
  }
}

window.MoonLiveAudio = { start, stop };

window.parent.MoonLiveAudio = { start, stop };
