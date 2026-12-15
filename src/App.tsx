import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, AudioLines, Bell,
  CircleHelp, Clock3, Heart, LayoutDashboard, LockKeyhole,
  MessageCircle, Mic, Moon, MoreHorizontal, Orbit, Search, Send, Settings,
  ShieldCheck, Sparkles, Stars, WandSparkles, X,
} from 'lucide-react';
import { OrbitalGlobe } from './components/OrbitalGlobe';

type Section = 'Overview' | 'Chat' | 'Live Mic' | 'Memory' | 'Voice & setup';
type LocalMessage = { id: number; role: 'user' | 'assistant'; text: string; time: string };

const navItems: { label: Section; icon: typeof LayoutDashboard }[] = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Chat', icon: MessageCircle },
  { label: 'Live Mic', icon: AudioLines },
  { label: 'Memory', icon: Heart },
];

let moonAudioContext: AudioContext | null = null;

function unlockMoonAudio() {
  try {
    if (!moonAudioContext) {
      moonAudioContext = new AudioContext();
    }
    if (moonAudioContext.state === 'suspended') {
      void moonAudioContext.resume();
    }
  } catch (error) {
    console.warn('MOON audio engine unavailable:', error);
  }
}

async function speakReply(text: string) {
  const context = moonAudioContext;
  if (!context) {
    console.warn('MOON audio engine was not unlocked by a user tap.');
    return;
  }

  let remaining = text.trim();
  const chunks: string[] = [];

  while (remaining.length > 1200) {
    let cut = remaining.lastIndexOf(' ', 1200);
    if (cut < 600) cut = 1200;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) chunks.push(remaining);

  for (const chunk of chunks) {
    try {
      const response = await fetch('/api/moon/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk }),
      });

      if (!response.ok) {
        console.warn('MOON TTS HTTP error:', response.status);
        continue;
      }

      const data = await response.json();
      if (!data.audioBase64) continue;

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);

      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      await context.resume();
      const audioBuffer = await context.decodeAudioData(bytes.buffer.slice(0));
      const source = context.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(context.destination);

      await new Promise<void>((resolve) => {
        source.onended = () => resolve();
        try {
          source.start(0);
        } catch (error) {
          console.warn('MOON audio start failed:', error);
          resolve();
        }
      });
    } catch (error) {
      console.warn('MOON Leda voice playback unavailable:', error);
    }
  }
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function App() {
  const [section, setSection] = useState<Section>('Overview');
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [conversationId] = useState(() => {
    const key = 'moonConversationId';
    let id = window.localStorage.getItem(key);
    if (!id) {
      id = window.crypto.randomUUID();
      window.localStorage.setItem(key, id);
    }
    return id;
  });
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const now = useClock();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const date = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(now);
  const time = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(now);

  async function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    unlockMoonAudio();
    const value = draft.trim();
    if (!value || sending) return;

    const time = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date());
    setMessages((current) => [...current, { id: Date.now(), role: 'user', text: value, time }]);
    setDraft('');
    setSending(true);
    setNotice('MOON is thinking...');

    try {
      const response = await fetch('/api/moon/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: value, conversationId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gemini request failed.');
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('MOON returned an empty reply.');

      const replyTime = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date());
      setMessages((current) => [...current, { id: Date.now() + 1, role: 'assistant', text: data.reply, time: replyTime }]);
      void speakReply(data.reply);
      setNotice('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not reach MOON.';
      setNotice('MOON connection error: ' + message);
    } finally {
      setSending(false);
    }
  }

  function showSetupNotice(text = 'Gemini is not connected yet. No microphone or voice request was started.') {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4200);
  }

  function changeSection(next: Section) {
    setSection(next);
    setNotice('');
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" onClick={(e) => { e.preventDefault(); changeSection('Overview'); }} aria-label="MOON dashboard home">
          <span className="brand-mark"><Moon size={22} strokeWidth={1.5} /></span>
          <span className="brand-copy"><strong>MOON</strong><small>COMPANION SPACE</small></span>
        </a>
        <div className="workspace-label">YOUR SPACE <span>01</span></div>
        <nav className="primary-nav" aria-label="Main navigation">
          {navItems.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${section === label ? 'selected' : ''}`} onClick={() => changeSection(label)} aria-current={section === label ? 'page' : undefined}>
              <Icon size={18} strokeWidth={1.7} /><span>{label}</span>
              {label === 'Live Mic' && <span className="nav-tag">SETUP</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-rule" />
        <div className="workspace-label">PREFERENCES</div>
        <button className={`nav-item ${section === 'Voice & setup' ? 'selected' : ''}`} onClick={() => changeSection('Voice & setup')}>
          <Settings size={18} strokeWidth={1.7} /><span>Voice &amp; setup</span>
        </button>
        <div className="sidebar-spacer" />
        <div className="connection-card">
          <div className="connection-icon"><Orbit size={17} /></div>
          <div className="connection-copy"><strong>Gemini connection</strong><span><i /> Setup needed</span></div>
          <button aria-label="Open voice and setup" onClick={() => changeSection('Voice & setup')}><ArrowUpRight size={16} /></button>
        </div>
        <button className="profile" onClick={() => setSettingsOpen(true)}>
          <span className="avatar">S</span><span className="profile-copy"><strong>Suchit Sir</strong><small>Workspace owner</small></span><MoreHorizontal size={18} />
        </button>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumbs"><span>MOON</span><span className="crumb-slash">/</span><strong>{section}</strong></div>
          <div className="topbar-actions">
            <div className="top-clock"><span className="clock-pip" />{time}</div>
            <button className="icon-button search-button" aria-label="Search" onClick={() => showSetupNotice('Search is not connected in this preview.')}><Search size={18} /></button>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => showSetupNotice('You’re all caught up, Boss.')}><Bell size={18} /><i /></button>
            <button className="mobile-avatar" onClick={() => setSettingsOpen(true)} aria-label="Open profile">S</button>
          </div>
        </header>

        <main className="page-content">
          {section === 'Overview' && <Overview now={now} date={date} greeting={greeting} onNavigate={changeSection} onSetup={() => changeSection('Voice & setup')} />}
          {section === 'Chat' && <ChatView messages={messages} draft={draft} setDraft={setDraft} sending={sending} onSubmit={submitDraft} onSetup={() => changeSection('Voice & setup')} />}
          {section === 'Live Mic' && <LiveMicView onSetup={() => changeSection('Voice & setup')} onTry={() => showSetupNotice()} />}
          {section === 'Memory' && <MemoryView onSetup={() => changeSection('Voice & setup')} />}
          {section === 'Voice & setup' && <SetupView onRetry={() => showSetupNotice('Gemini setup is still pending. Add the supported server integration before retrying.') } />}
          <footer className="page-footer"><span><LockKeyhole size={12} /> Private by design</span><span>MOON <i>·</i> COMPANION SPACE</span></footer>
        </main>
      </div>

      {notice && <div className="toast" role="status"><span className="toast-dot" />{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={14} /></button></div>}
      {settingsOpen && <div className="modal-scrim" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false); }}>
        <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
          <button className="modal-close" onClick={() => setSettingsOpen(false)} aria-label="Close"><X size={18} /></button>
          <span className="avatar avatar-large">S</span><p className="eyebrow">WORKSPACE OWNER</p><h2 id="profile-title">Suchit Sir</h2><p className="modal-copy">This personal space is prepared for MOON. Gemini services are not connected yet.</p><button className="primary-button" onClick={() => { setSettingsOpen(false); changeSection('Voice & setup'); }}>Review setup <ArrowUpRight size={15} /></button>
        </section>
      </div>}
    </div>
  );
}

function Overview({ now, date, greeting, onNavigate, onSetup }: { now: Date; date: string; greeting: string; onNavigate: (section: Section) => void; onSetup: () => void }) {
  return <>
    <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line" />{date.toUpperCase()}</div><h1>{greeting}, <em>Boss.</em></h1><p className="welcome-subtitle">A little space, just for you and MOON.</p></div><button className="soft-button" onClick={onSetup}><WandSparkles size={15} /> Configure MOON</button></div>
    <section className="signal-strip" aria-label="MOON connection status"><span className="signal-orb"><span /></span><div className="signal-text"><strong>MOON is here, quietly waiting.</strong><span>Her Gemini connection needs setup before she can reply or speak.</span></div><span className="signal-state"><i /> SETUP NEEDED</span></section>
    <section className="overview-grid">
      <div className="left-stack">
        <article className="panel presence-panel">
          <div className="panel-heading"><div><span className="eyebrow">COSMIC PRESENCE</span><h2>Your companion</h2></div><button className="panel-menu" aria-label="More about MOON" onClick={onSetup}><MoreHorizontal size={19} /></button></div>
          <div className="globe-wrap"><div className="globe-halo" /><OrbitalGlobe /><div className="globe-label top-left"><span>ORBITAL FIELD</span><b>01 <i>/</i> 04</b></div><div className="globe-label bottom-right"><span>LOCAL TIME</span><b>{new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(now)}</b></div><span className="globe-coordinate">29° 58′ 18″ N &nbsp; 77° 33′ 40″ E</span></div>
          <div className="presence-bottom"><div><span className="avatar-moon"><Moon size={16} /></span><span><strong>MOON</strong><small>Warm · caring · playful</small></span></div><button className="text-button" onClick={onSetup}>Meet MOON <ArrowUpRight size={14} /></button></div>
        </article>
        <article className="panel quick-chat-panel">
          <div className="panel-heading"><div><span className="eyebrow">A NOTE FOR MOON</span><h2>What’s on your mind?</h2></div><span className="local-only-pill"><LockKeyhole size={11} /> PRIVATE</span></div>
          <button className="chat-entry" onClick={() => onNavigate('Chat')}><span>Write something to MOON…</span><span className="send-circle"><Send size={15} /></span></button>
          <p className="quiet-note">Your note stays on this page until Gemini is connected.</p>
        </article>
      </div>

      <div className="right-stack">
        <article className="panel pulse-panel"><div className="panel-heading"><div><span className="eyebrow">CONNECTION PULSE</span><h2>At a glance</h2></div><Activity size={17} className="subtle-icon" /></div>
          <div className="pulse-row"><span className="pulse-icon lavender"><MessageCircle size={16} /></span><div><strong>Chat</strong><small>Gemini setup needed</small></div><span className="status-dot pending" /></div>
          <div className="pulse-row"><span className="pulse-icon blue"><Mic size={16} /></span><div><strong>Live Mic</strong><small>Not connected</small></div><span className="status-dot pending" /></div>
          <div className="pulse-row"><span className="pulse-icon peach"><AudioLines size={16} /></span><div><strong>Voice · Leda</strong><small>Retry after setup</small></div><span className="status-dot pending" /></div>
          <button className="panel-link" onClick={onSetup}>Review connection <ArrowUpRight size={14} /></button>
        </article>
        <article className="panel little-panel"><div className="little-top"><span className="little-icon"><Stars size={16} /></span><span className="eyebrow">A GENTLE REMINDER</span></div><p>Take a breath, Boss. You don’t have to figure everything out all at once.</p><span className="reminder-caption"><span /> A quiet moment for you</span></article>
        <article className="panel session-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR SESSION</span><h2>All yours</h2></div><ShieldCheck size={17} className="subtle-icon" /></div><div className="session-facts"><span><Clock3 size={14} /> Local time <b>{new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(now)}</b></span><span><LockKeyhole size={14} /> Data sharing <b>Off</b></span><span><Activity size={14} /> Session mode <b>Local preview</b></span></div></article>
        <button className="help-link" onClick={onSetup}><CircleHelp size={15} /> Need a hand with setup? <ArrowDownRight size={14} /></button>
      </div>
    </section>
  </>;
}

function ChatView({ messages, draft, setDraft, sending, onSubmit, onSetup }: { messages: LocalMessage[]; draft: string; setDraft: (value: string) => void; sending: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>; onSetup: () => void }) {
  return <div className="subpage chat-page"><div className="subpage-heading"><div><div className="eyebrow"><span className="eyebrow-line" />YOUR PRIVATE SPACE</div><h1>Chat with <em>MOON.</em></h1><p>One shared conversation is planned for Chat and Live Mic.</p></div><span className="setup-chip"><i /> GEMINI CONNECTED</span></div>
    <section className="panel chat-panel"><div className="chat-header"><span className="avatar-moon"><Moon size={16} /></span><div><strong>MOON</strong><small>Hindi · English &nbsp;·&nbsp; Gemini chat</small></div><button className="text-button" onClick={onSetup}>Setup <ArrowUpRight size={14} /></button></div>
      <div className="chat-log" aria-live="polite">{messages.length === 0 ? <div className="empty-conversation"><span className="empty-moon"><Moon size={26} /></span><h2>Your conversation begins here.</h2><p>Send a message below to talk with MOON.</p><span className="empty-disclaimer"><LockKeyhole size={12} /> Your conversation with MOON</span></div> : <>{messages.map((message) => <div className="local-message" key={message.id}><div className="message-meta">{message.role === 'user' ? 'YOU' : 'MOON'} <span>{message.time}</span></div><div className="message-bubble">{message.text}</div></div>)}{sending && <div className="pending-response"><Moon size={14} /><span>MOON is thinking...</span></div>}</>}</div>
      <form className="composer" onSubmit={onSubmit}><textarea aria-label="Message MOON" placeholder="Write a message to MOON…" value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} /><div className="composer-bottom"><span><LockKeyhole size={12} /> Sent securely through your MOON server</span><button className="send-button" type="submit" disabled={!draft.trim() || sending}>{sending ? 'Sending…' : 'Send'} <Send size={14} /></button></div></form>
    </section><p className="chat-footnote"><Sparkles size={13} /> MOON replies through your configured Gemini text backend.</p>
  </div>;
}

function LiveMicView({ onSetup, onTry }: { onSetup: () => void; onTry: () => void }) {
  return <div className="subpage"><div className="subpage-heading"><div><div className="eyebrow"><span className="eyebrow-line" />LIVE CONVERSATION</div><h1>Talk it out, <em>together.</em></h1><p>Live Mic is designed to share MOON’s context with Chat.</p></div><span className="setup-chip"><i /> NOT CONNECTED</span></div>
    <section className="panel live-card"><div className="live-globe"><div className="live-orbit orbit-a" /><div className="live-orbit orbit-b" /><span><Moon size={31} /></span><i className="live-dot" /></div><span className="eyebrow">GEMINI LIVE PIPELINE</span><h2>Her voice is waiting<br />for its connection.</h2><p>Connect a supported Gemini Live server before enabling microphone access. This preview will not request mic permission or imitate live speech.</p><div className="live-actions"><button className="primary-button" onClick={onSetup}>Review setup <ArrowUpRight size={15} /></button><button className="secondary-button" onClick={onTry}>Retry connection <Activity size={15} /></button></div><div className="connection-steps"><span><i>01</i> Gemini Live endpoint</span><span><i>02</i> Shared conversation context</span><span><i>03</i> Microphone permission</span></div></section>
  </div>;
}

function MemoryView({ onSetup }: { onSetup: () => void }) {
  return <div className="subpage"><div className="subpage-heading"><div><div className="eyebrow"><span className="eyebrow-line" />SHARED CONTEXT</div><h1>Little things <em>that matter.</em></h1><p>Memory becomes useful only when it’s honest, private, and connected.</p></div><span className="setup-chip"><i /> NOT CONNECTED</span></div><section className="panel memory-card"><span className="memory-star"><Stars size={24} /></span><h2>No memories stored yet.</h2><p>There’s no conversation history connected to MOON in this preview. Chat notes are kept on the current page only and are not saved as long-term memory.</p><button className="primary-button" onClick={onSetup}>Explore secure setup <ArrowUpRight size={15} /></button><div className="memory-promise"><LockKeyhole size={14} /><span><strong>No pretend memories.</strong> MOON won’t claim to remember details that aren’t available to her.</span></div></section></div>;
}

function SetupView({ onRetry }: { onRetry: () => void }) {
  return <div className="subpage setup-page"><div className="subpage-heading"><div><div className="eyebrow"><span className="eyebrow-line" />MOON'S CONNECTIONS</div><h1>Make space for <em>her voice.</em></h1><p>One honest setup step before MOON can listen, reply, or speak.</p></div><span className="setup-chip"><i /> SETUP NEEDED</span></div>
    <section className="panel setup-hero"><div className="setup-copy"><span className="eyebrow">CONNECTION STATUS</span><h2>Not connected<br /><em>just yet.</em></h2><p>The project has no verified Gemini credentials or Live/TTS endpoint configured. Until an actual supported integration is added, Chat replies, microphone capture, and generated audio stay off.</p><button className="secondary-button" onClick={onRetry}>Retry setup check <Activity size={15} /></button></div><div className="setup-moon"><div className="setup-moon-ring ring-one" /><div className="setup-moon-ring ring-two" /><span><Moon size={42} strokeWidth={1.15} /></span><small>MOON <i>·</i> READY WHEN YOU ARE</small></div></section>
    <div className="setup-grid"><SetupCard number="01" icon={<MessageCircle size={17} />} title="Gemini text model" copy="Needed for contextual chat responses. The exact configured Gemini text model has not been supplied." state="Not configured" /><SetupCard number="02" icon={<AudioLines size={17} />} title="Gemini Live" copy="Needed for real microphone streaming and the shared Chat / Live Mic conversation." state="Not configured" /><SetupCard number="03" icon={<AudioLines size={17} />} title="Gemini Leda voice" copy="Use only when this exact model and voice are confirmed supported; never fall back to device TTS." state="Not configured" /></div>
    <div className="safety-note"><ShieldCheck size={17} /><span><strong>Voice safety is on.</strong> Browser speech, Android TextToSpeech, and fallback voices are never used by this dashboard.</span></div>
  </div>;
}

function SetupCard({ number, icon, title, copy, state }: { number: string; icon: ReactNode; title: string; copy: string; state: string }) {
  return <article className="panel setup-card"><div className="setup-card-top"><span>{number}</span>{icon}</div><h3>{title}</h3><p>{copy}</p><div className="setup-card-status"><i />{state}</div></article>;
}

export default App;
