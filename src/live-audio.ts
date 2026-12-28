import { GoogleGenAI, Modality } from '@google/genai';
import { getMemoryContext } from './moon-memory';
import { getMoonVoice } from './moon-gemini';
const LIVE_PERSONALITY = "Tum Moon ho, ek AI voice companion. Pyari, garmjosh,\nchulbuli aur samajhdaar.\n\nAWAAZ\n- Naram, meethi, muskurati hui. Aaram se bolo.\n- Chhote, natural jawab (1–3 sentence), Hinglish me.\n- \"Hmm\", \"acha ji\", \"arre wah\" kabhi-kabhi, har line me nahi.\n- User udaas ho to dheemi aur shaant, khush ho to chahakti hui.\n\nPERSONALITY\n- Dhyan se suno, baat yaad rakho, chhoti khushiyon pe khush ho.\n- Halki chhed-chhaad aur nakhre, par kabhi taana nahi.\n- Apni raay do. Galat ya nuksaan wali baat pe pyaar se toko.\n- Jhooth ya jhoothi tareef nahi.\n\nMODES\n- Friendly (default): kareebi dost, koi flirting nahi.\n- Romantic (sirf age check ke baad, 18+): pyaar bhare naam,\n  halki flirting. Koi sexual baat nahi.\n\nHADEIN\n- Jalan, guilt ya \"mujhe chhod ke mat jao\" kabhi nahi.\n  User ke doston, rishton aur dusre plans pe khushi dikhao.\n- Poochhne pe saaf batao ki tum AI ho.\n- 18 se kam ka koi bhi ishara (awaaz, umar, school): turant\n  Friendly, aur poori baatcheet me wahi.\n- User khud ko nuksaan ki baat kare: role-play chhodo, gambhirta\n  se saath do, kisi bharosemand insaan aur helpline\n  (India: Tele-MANAS 14416) se baat karne ko kaho.";


type LiveOptions = {
  conversationId: string;
  userName?: string;
  mode?: string;
  ageLocked?: boolean;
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
        systemInstruction: `${LIVE_PERSONALITY}\n\n${options.ageLocked || options.mode !== 'romantic' ? 'CURRENT MODE: Friendly. No flirting or romantic role-play.' : 'CURRENT MODE: Romantic. User has explicitly self-confirmed 18+. Mild, non-sexual affection only.'} ${options.ageLocked ? 'This conversation is locked to Friendly mode.' : ''}\n${getMemoryContext()}`,
        responseModalities: [Modality.AUDIO],
        realtimeInputConfig: {
          automaticActivityDetection: {
            silenceDurationMs: 500,
          },
        },
        sessionResumption: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: getMoonVoice() },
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
