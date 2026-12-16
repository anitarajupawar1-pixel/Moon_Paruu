import "./moon-gemini";
import "./live-audio";
export default function App() {
  return (
    <main className="moon-shell">
      <iframe
        className="moon-frame"
        src="/moon-original.html"
        title="MOON — The Suchit AI"
        allow="microphone; autoplay"
      />
    </main>
  );
}
