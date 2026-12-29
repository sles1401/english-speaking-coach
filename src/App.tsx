import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import { exportSessionPdf } from "./pdfExport";
import { SIXTEEN_TENSES, type TenseEntry } from "./grammarData";

type PracticeMode =
  | "free_chat"
  | "roleplay"
  | "discord_hangout"
  | "job_interview"
  | "targeted_drill";

type RoleplayScenario =
  | "coffee_shop"
  | "job_interview"
  | "hotel_travel"
  | "doctor_visit"
  | "custom";

type ConnectionState = "idle" | "connecting" | "connected";

interface TranscriptEntry {
  id: string;
  source: "user" | "model";
  text: string;
  isFinal: boolean;
}

interface LanguageTip {
  id: string;
  category: "grammar" | "phrasing" | "pronunciation" | "vocabulary";
  original: string;
  improved: string;
  explanation: string;
  createdAt: string;
}

interface VocabItem {
  id: string;
  word: string;
  meaning: string;
  example: string;
  createdAt: string;
}

interface MovieRec {
  title: string;
  year: string;
  genre: string;
  level: string;
  whyGoodForEnglish: string;
  spoilerSummary: string;
  usefulPhrases: string[];
}

interface SessionRecord {
  id: string;
  mode: PracticeMode;
  topic?: string;
  startedAt: string;
  endedAt: string;
  tipsCount: number;
  tips: LanguageTip[];
  vocabulary?: VocabItem[];
  transcript?: TranscriptEntry[];
  transcriptPreview: string[];
}

interface ProgressData {
  focusAreas: string[];
  vocabulary?: VocabItem[];
  sessions: SessionRecord[];
}

const MODE_LABELS: Record<PracticeMode, string> = {
  free_chat: "Free Chat",
  roleplay: "Roleplay Simulation",
  discord_hangout: "Discord Speaking Partner",
  job_interview: "Job Interview",
  targeted_drill: "Targeted Pronunciation & Grammar Drill",
};

const ROLEPLAY_SCENARIOS: Array<{
  id: RoleplayScenario;
  label: string;
  icon: string;
  hint: string;
}> = [
  {
    id: "coffee_shop",
    label: "Coffee Shop",
    icon: "☕",
    hint: "Order a drink & chat with the barista",
  },
  {
    id: "job_interview",
    label: "Job Interview",
    icon: "💼",
    hint: "Answer real interview questions",
  },
  {
    id: "hotel_travel",
    label: "Hotel & Travel",
    icon: "🏨",
    hint: "Check in & ask for recommendations",
  },
  {
    id: "doctor_visit",
    label: "Clinic Visit",
    icon: "🩺",
    hint: "Describe symptoms & understand advice",
  },
  {
    id: "custom",
    label: "Custom Scene",
    icon: "✨",
    hint: "Use your own topic below",
  },
];

const QUICK_TOPICS = [
  "Daily Life & Routines",
  "Public Speaking & Presentations",
  "Movies, Music & Hobbies",
  "Work & Career Goals",
  "Talking with Friends on Discord",
  "Travel & Food",
];

const STORAGE_KEY = "speakflow_progress_v1";

function loadLocalProgress(): ProgressData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ProgressData) : null;
  } catch {
    return null;
  }
}

function saveLocalProgress(data: ProgressData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function speakWord(text: string) {
  if (!("speechSynthesis" in window) || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.92;
  window.speechSynthesis.speak(utterance);
}

export default function App() {
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<PracticeMode>("free_chat");
  const [roleplayScenario, setRoleplayScenario] =
    useState<RoleplayScenario>("coffee_shop");
  const [silenceDurationMs, setSilenceDurationMs] = useState<number>(2200);
  const [customTopic, setCustomTopic] = useState("");
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("idle");
  const [muted, setMuted] = useState(false);
  const [holdToTalk, setHoldToTalk] = useState(false);
  const [isHoldingMic, setIsHoldingMic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [tips, setTips] = useState<LanguageTip[]>([]);
  const [sessionVocab, setSessionVocab] = useState<VocabItem[]>([]);
  const [progress, setProgress] = useState<ProgressData>({
    focusAreas: [],
    vocabulary: [],
    sessions: [],
  });
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null,
  );
  const [rightTab, setRightTab] = useState<
    "feedback" | "vocab" | "grammar" | "movies" | "history"
  >("feedback");
  const [grammarFilter, setGrammarFilter] = useState<
    "All" | TenseEntry["group"]
  >("All");
  const [grammarQuery, setGrammarQuery] = useState("");
  const [movieGenre, setMovieGenre] = useState("Any");
  const [movies, setMovies] = useState<MovieRec[]>([]);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [openSpoilers, setOpenSpoilers] = useState<Record<number, boolean>>({});
  const [showGuide, setShowGuide] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [textDraft, setTextDraft] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const transcriptSourcesRef = useRef<Map<string, "user" | "model">>(
    new Map(),
  );
  const sessionRef = useRef<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<string>("");
  const interactionIdRef = useRef<string>("");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => setApiKeyConfigured(Boolean(data.apiKeyConfigured)))
      .catch(() => setApiKeyConfigured(false));

    const cached = loadLocalProgress();
    if (cached) {
      setProgress(cached);
    }

    fetch("/api/progress")
      .then((r) => r.json())
      .then((data: ProgressData) => {
        setProgress((prev) => {
          const merged: ProgressData = {
            focusAreas:
              data.focusAreas?.length > 0 ? data.focusAreas : prev.focusAreas,
            vocabulary: prev.vocabulary ?? [],
            sessions:
              prev.sessions.length >= (data.sessions?.length ?? 0)
                ? prev.sessions
                : data.sessions,
          };
          saveLocalProgress(merged);
          return merged;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts]);

  function upsertTranscript(
    id: string,
    source: "user" | "model",
    delta: string,
    isFinal: boolean,
  ) {
    setTranscripts((prev) => {
      const idx = prev.findIndex((t) => t.id === id && t.source === source);
      if (idx === -1) {
        return [...prev, { id, source, text: delta, isFinal }];
      }
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        text: isFinal && delta ? delta : next[idx].text + delta,
        isFinal: isFinal || next[idx].isFinal,
      };
      return next;
    });
  }

  async function startSession() {
    setError(null);
    setConnectionState("connecting");
    setTranscripts([]);
    transcriptSourcesRef.current.clear();
    setTips([]);
    setSessionVocab([]);
    setMuted(holdToTalk);
    setIsHoldingMic(false);

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          roleplayScenario,
          customTopic,
          silenceDurationMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to start session");
      }

      const { interactionId, authToken } = data as {
        interactionId: string;
        authToken: string;
      };
      interactionIdRef.current = interactionId;
      startedAtRef.current = new Date().toISOString();

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = mediaStream;

      const clientAi = new GoogleGenAI({
        apiKey: authToken,
        apiVersion: "v1beta",
      });
      const transport = new InteractionWebRTCTransport({
        mediaStream,
        audioElement: audioRef.current ?? undefined,
      });

      const session = await (clientAi.interactions as any).connect(
        interactionId,
        { transport, api_version: "v1beta" },
        { timeout_ms: 30_000 },
      );
      sessionRef.current = session;
      if (holdToTalk) {
        session.transport?.setAudioEnabled?.(false);
      }
      setConnectionState("connected");

      void listenLoop(clientAi, interactionId, transport, session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect");
      cleanupMedia();
      setConnectionState("idle");
    }
  }

  async function listenLoop(
    clientAi: GoogleGenAI,
    interactionId: string,
    transport: InteractionWebRTCTransport,
    initialSession: any,
  ) {
    let activeSession = initialSession;
    try {
      while (activeSession) {
        for await (const event of activeSession.receive()) {
          if (event.event_type === "output.transcript.start") {
            const source: "user" | "model" =
              event.source === "user" ? "user" : "model";
            if (event.transcript_id) {
              transcriptSourcesRef.current.set(event.transcript_id, source);
            }
            if (event.text) {
              upsertTranscript(
                event.transcript_id,
                source,
                event.text,
                false,
              );
            }
          } else if (event.event_type === "output.transcript.delta") {
            const source: "user" | "model" =
              event.source === "user"
                ? "user"
                : transcriptSourcesRef.current.get(event.transcript_id) ??
                  "model";
            upsertTranscript(
              event.transcript_id,
              source,
              event.text ?? "",
              false,
            );
          } else if (event.event_type === "output.transcript.stop") {
            const source: "user" | "model" =
              event.source === "user"
                ? "user"
                : transcriptSourcesRef.current.get(event.transcript_id) ??
                  "model";
            upsertTranscript(
              event.transcript_id,
              source,
              event.text ?? "",
              event.transcription_type === "final" || true,
            );
          } else if (
            event.event_type === "function_call" &&
            event.name === "log_language_tip"
          ) {
            const args =
              typeof event.arguments === "string"
                ? JSON.parse(event.arguments)
                : event.arguments ?? {};
            const newTip: LanguageTip = {
              id: event.call_id ?? crypto.randomUUID(),
              category: args.category ?? "phrasing",
              original: args.original ?? "",
              improved: args.improved ?? "",
              explanation: args.explanation ?? "",
              createdAt: new Date().toISOString(),
            };
            setTips((prev) => [newTip, ...prev]);

            await activeSession.send({
              event_type: "function_result",
              call_id: event.call_id,
              name: event.name,
              is_error: false,
              result: JSON.stringify({ logged: true }),
            });
          } else if (
            event.event_type === "function_call" &&
            event.name === "log_vocabulary"
          ) {
            const args =
              typeof event.arguments === "string"
                ? JSON.parse(event.arguments)
                : event.arguments ?? {};
            const item: VocabItem = {
              id: event.call_id ?? crypto.randomUUID(),
              word: args.word ?? "",
              meaning: args.meaning ?? "",
              example: args.example ?? "",
              createdAt: new Date().toISOString(),
            };
            if (item.word) {
              setSessionVocab((prev) => [item, ...prev]);
              setProgress((prev) => {
                const existing = prev.vocabulary ?? [];
                if (
                  existing.some(
                    (v) => v.word.toLowerCase() === item.word.toLowerCase(),
                  )
                ) {
                  return prev;
                }
                const next = {
                  ...prev,
                  vocabulary: [item, ...existing].slice(0, 100),
                };
                saveLocalProgress(next);
                return next;
              });
            }

            await activeSession.send({
              event_type: "function_result",
              call_id: event.call_id,
              name: event.name,
              is_error: false,
              result: JSON.stringify({ saved: true }),
            });
          } else if (event.event_type === "interaction.requires_reconnection") {
            activeSession.detach();
            activeSession = await (clientAi.interactions as any).connect(
              interactionId,
              { transport, api_version: "v1beta" },
              { timeout_ms: 30_000 },
            );
            sessionRef.current = activeSession;
            break;
          } else if (event.event_type === "error") {
            setError(event.error?.message ?? "Live session error");
          }
        }
        if (sessionRef.current !== activeSession) {
          break;
        }
      }
    } catch {
      // Session ended or disconnected
    }
  }

  function cleanupMedia() {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  }

  async function endSession() {
    const active = sessionRef.current;
    sessionRef.current = null;
    try {
      await active?.complete?.();
    } catch {
      // Ignore close errors
    }
    cleanupMedia();
    setConnectionState("idle");

    if (
      transcripts.length > 0 ||
      tips.length > 0 ||
      sessionVocab.length > 0
    ) {
      const record: SessionRecord = {
        id: interactionIdRef.current || crypto.randomUUID(),
        mode,
        topic:
          customTopic.trim() ||
          (mode === "roleplay"
            ? ROLEPLAY_SCENARIOS.find((s) => s.id === roleplayScenario)?.label
            : undefined),
        startedAt: startedAtRef.current || new Date().toISOString(),
        endedAt: new Date().toISOString(),
        tipsCount: tips.length,
        tips,
        vocabulary: sessionVocab,
        transcript: transcripts,
        transcriptPreview: transcripts
          .slice(-6)
          .map((t) => `${t.source === "user" ? "You" : "Coach"}: ${t.text}`),
      };
      const optimistic: ProgressData = {
        ...progress,
        sessions: [record, ...progress.sessions].slice(0, 30),
      };
      setProgress(optimistic);
      saveLocalProgress(optimistic);
      setExpandedSessionId(record.id);

      try {
        await fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session: record }),
        });
      } catch {
        // Local storage already persisted the session
      }
    }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    sessionRef.current?.transport?.setAudioEnabled?.(!next);
  }

  function startHoldMic() {
    if (connectionState !== "connected" || !holdToTalk) return;
    setIsHoldingMic(true);
    setMuted(false);
    sessionRef.current?.transport?.setAudioEnabled?.(true);
  }

  function stopHoldMic() {
    if (!holdToTalk) return;
    setIsHoldingMic(false);
    setMuted(true);
    sessionRef.current?.transport?.setAudioEnabled?.(false);
  }

  function toggleHoldToTalkMode() {
    const next = !holdToTalk;
    setHoldToTalk(next);
    setIsHoldingMic(false);
    if (connectionState === "connected") {
      setMuted(next);
      sessionRef.current?.transport?.setAudioEnabled?.(!next);
    }
  }

  useEffect(() => {
    if (connectionState !== "connected" || !holdToTalk) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      startHoldMic();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      stopHoldMic();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [connectionState, holdToTalk]);

  async function sendTextMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = textDraft.trim();
    if (!text || !sessionRef.current) return;
    setTextDraft("");
    upsertTranscript(crypto.randomUUID(), "user", text, true);
    await sessionRef.current.send({
      event_type: "input",
      content: [{ type: "text", text }],
      mode: "immediate",
    });
  }

  const allVocab = progress.vocabulary ?? [];

  async function generateMovies() {
    setError(null);
    setLoadingMovies(true);
    setOpenSpoilers({});
    try {
      const res = await fetch("/api/movies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ genre: movieGenre, level: "Intermediate" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate movie recommendations");
      }
      setMovies(data.movies ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load recommendations",
      );
    } finally {
      setLoadingMovies(false);
    }
  }
  const pronunciationCount = tips.filter(
    (t) => t.category === "pronunciation",
  ).length;

  return (
    <div className={`app-backdrop ${darkMode ? "dark" : ""}`}>
      <div className="app-shell">
        <header className="header">
          <div className="brand">
            <div
              className={`voice-orb ${connectionState} ${isHoldingMic ? "speaking" : ""}`}
              aria-hidden="true"
            >
              <span className="orb-core" />
            </div>
            <div>
              <h1>SpeakFlow</h1>
              <p className="subtitle">
                Interactive English Studio · Roleplay, Vocab &amp; Pronunciation
              </p>
            </div>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="btn-small"
              onClick={() => setDarkMode((d) => !d)}
              title="Toggle light/dark theme"
            >
              {darkMode ? "☀️ Light" : "🌙 Dark"}
            </button>
            <button
              type="button"
              className="btn-small"
              onClick={() => setShowGuide(true)}
            >
              ❓ User Guide
            </button>
            <div className="status-pill">
              <span className={`status-dot ${connectionState}`} />
              {connectionState === "idle" && "Ready to Practice"}
              {connectionState === "connecting" && "Connecting Studio..."}
              {connectionState === "connected" && (
                <span className="wave-inline">
                  Live Voice
                  <span className="wave-bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              )}
            </div>
          </div>
        </header>

        {apiKeyConfigured === false && (
          <div className="banner">
            <strong>Setup needed:</strong> Copy <code>.env.example</code> to{" "}
            <code>.env</code> and add your <code>GEMINI_API_KEY</code> from
            Google AI Studio, then restart the server.
          </div>
        )}

        {error && <div className="banner error">{error}</div>}

        <section className="controls-card">
          <div className="field">
            <label htmlFor="mode-select">Practice Mode</label>
            <select
              id="mode-select"
              value={mode}
              disabled={connectionState !== "idle"}
              onChange={(e) => setMode(e.target.value as PracticeMode)}
            >
              {Object.entries(MODE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="pause-select">Thinking Pause</label>
            <select
              id="pause-select"
              value={silenceDurationMs}
              disabled={connectionState !== "idle"}
              onChange={(e) => setSilenceDurationMs(Number(e.target.value))}
            >
              <option value={1000}>Normal (1.0s)</option>
              <option value={2200}>Relaxed (2.2s — Recommended)</option>
              <option value={3500}>Extra Patient (3.5s)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="topic-input">
              {mode === "job_interview"
                ? "Target Role (optional)"
                : "Topic (optional)"}
            </label>
            <input
              id="topic-input"
              type="text"
              placeholder={
                mode === "job_interview"
                  ? "e.g., Frontend Developer, Product Manager"
                  : "e.g., Ordering coffee or talking about movies"
              }
              value={customTopic}
              disabled={connectionState !== "idle"}
              onChange={(e) => setCustomTopic(e.target.value)}
            />
          </div>

          <div className="btn-row">
            <button
              type="button"
              className={holdToTalk ? "primary" : ""}
              onClick={toggleHoldToTalkMode}
              title="Keep mic muted until you hold the Speak button or Spacebar"
            >
              {holdToTalk ? "Hold Mic: ON" : "Hold Mic: OFF"}
            </button>
            {connectionState === "idle" ? (
              <button
                className="primary glow-btn"
                onClick={startSession}
                disabled={apiKeyConfigured === false}
              >
                Start Voice Practice
              </button>
            ) : (
              <>
                {!holdToTalk && (
                  <button
                    onClick={toggleMute}
                    disabled={connectionState !== "connected"}
                  >
                    {muted ? "Unmute Mic" : "Mute Mic"}
                  </button>
                )}
                <button className="danger" onClick={endSession}>
                  End &amp; Save
                </button>
              </>
            )}
          </div>
        </section>

        {(mode === "free_chat" || mode === "discord_hangout") && (
          <section className="topic-strip" aria-label="Quick Topics">
            <span className="topic-strip-label">Quick Topics:</span>
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                disabled={connectionState !== "idle"}
                className={`topic-chip ${customTopic === topic ? "active" : ""}`}
                onClick={() =>
                  setCustomTopic(customTopic === topic ? "" : topic)
                }
              >
                {topic}
              </button>
            ))}
          </section>
        )}

        {mode === "roleplay" && (
          <section className="scenario-strip" aria-label="Roleplay Scenarios">
            {ROLEPLAY_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                disabled={connectionState !== "idle"}
                className={`scenario-card ${roleplayScenario === sc.id ? "active" : ""}`}
                onClick={() => setRoleplayScenario(sc.id)}
              >
                <span className="scenario-icon">{sc.icon}</span>
                <span className="scenario-text">
                  <strong>{sc.label}</strong>
                  <small>{sc.hint}</small>
                </span>
              </button>
            ))}
          </section>
        )}

        <audio ref={audioRef} autoPlay playsInline hidden />

        <main className="main-grid">
          <section className="panel">
            <div className="panel-header-row">
              <h2>Live Conversation</h2>
              <span className="panel-pill">
                {transcripts.length} turn{transcripts.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="transcript-list">
              {transcripts.length === 0 ? (
                <div className="empty-hero">
                  <div className="empty-svg" aria-hidden="true">
                    <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
                      <circle
                        cx="28"
                        cy="28"
                        r="27"
                        fill="url(#sfGrad)"
                        fillOpacity="0.16"
                        stroke="url(#sfGrad)"
                        strokeWidth="1.5"
                      />
                      <rect
                        x="23"
                        y="15"
                        width="10"
                        height="18"
                        rx="5"
                        fill="url(#sfGrad)"
                      />
                      <path
                        d="M18 27C18 32.5228 22.4772 37 28 37C33.5228 37 38 32.5228 38 27"
                        stroke="#A5B4FC"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <path
                        d="M28 37V42M23 42H33"
                        stroke="#A5B4FC"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <defs>
                        <linearGradient
                          id="sfGrad"
                          x1="8"
                          y1="8"
                          x2="48"
                          y2="48"
                          gradientUnits="userSpaceOnUse"
                        >
                          <stop stopColor="#6366F1" />
                          <stop offset="1" stopColor="#A855F7" />
                        </linearGradient>
                      </defs>
                    </svg>
                  </div>
                  <h3>Ready when you are</h3>
                  <p>
                    Click <strong>Start Voice Practice</strong> and speak at your
                    own pace. Your messages appear on the <strong>right</strong>
                    , and SpeakFlow Coach replies on the <strong>left</strong>.
                  </p>
                </div>
              ) : (
                transcripts.map((item) => (
                  <div
                    key={`${item.source}-${item.id}`}
                    className={`bubble ${item.source}`}
                  >
                    <div className="bubble-header">
                      <span className={`speaker-badge ${item.source}`}>
                        {item.source === "user" ? "You" : "SpeakFlow Coach"}
                      </span>
                      {!item.isFinal && (
                        <span className="live-tag">speaking...</span>
                      )}
                    </div>
                    <div className="bubble-text">{item.text}</div>
                  </div>
                ))
              )}
              <div ref={transcriptEndRef} />
            </div>

            {holdToTalk && connectionState === "connected" && (
              <button
                type="button"
                className={`hold-mic-btn ${isHoldingMic ? "holding" : ""}`}
                onPointerDown={startHoldMic}
                onPointerUp={stopHoldMic}
                onPointerLeave={stopHoldMic}
                onPointerCancel={stopHoldMic}
              >
                {isHoldingMic
                  ? "Listening... Release when done"
                  : "Hold to Speak (or hold Spacebar)"}
              </button>
            )}

            <form className="text-input-row" onSubmit={sendTextMessage}>
              <input
                type="text"
                placeholder="Optional: type a message or interrupt..."
                value={textDraft}
                disabled={connectionState !== "connected"}
                onChange={(e) => setTextDraft(e.target.value)}
              />
              <button
                type="submit"
                disabled={connectionState !== "connected" || !textDraft.trim()}
              >
                Send
              </button>
            </form>
          </section>

          <section className="panel">
            <div className="panel-header-row right-header">
              <div className="tab-group" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "feedback"}
                  className={`tab-btn ${rightTab === "feedback" ? "active" : ""}`}
                  onClick={() => setRightTab("feedback")}
                >
                  Feedback{tips.length > 0 ? ` (${tips.length})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "vocab"}
                  className={`tab-btn ${rightTab === "vocab" ? "active" : ""}`}
                  onClick={() => setRightTab("vocab")}
                >
                  Vocab ({allVocab.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "grammar"}
                  className={`tab-btn ${rightTab === "grammar" ? "active" : ""}`}
                  onClick={() => setRightTab("grammar")}
                >
                  16 Tenses
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "movies"}
                  className={`tab-btn ${rightTab === "movies" ? "active" : ""}`}
                  onClick={() => setRightTab("movies")}
                >
                  Movies
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === "history"}
                  className={`tab-btn ${rightTab === "history" ? "active" : ""}`}
                  onClick={() => setRightTab("history")}
                >
                  History ({progress.sessions.length})
                </button>
              </div>
              <button
                type="button"
                className="btn-small export-pill"
                title="Download PDF study report"
                onClick={() => {
                  const hasCurrent =
                    transcripts.length > 0 ||
                    tips.length > 0 ||
                    sessionVocab.length > 0;
                  const latest = progress.sessions[0];
                  if (hasCurrent || !latest) {
                    exportSessionPdf({
                      modeLabel: MODE_LABELS[mode],
                      topic: customTopic.trim() || undefined,
                      dateIso: new Date().toISOString(),
                      focusAreas: progress.focusAreas,
                      tips,
                      vocabulary: sessionVocab.length > 0 ? sessionVocab : allVocab.slice(0, 10),
                      transcript: transcripts,
                    });
                  } else {
                    exportSessionPdf({
                      modeLabel: MODE_LABELS[latest.mode] ?? latest.mode,
                      topic: latest.topic,
                      dateIso: latest.endedAt,
                      focusAreas: progress.focusAreas,
                      tips: latest.tips,
                      vocabulary: latest.vocabulary ?? [],
                      transcript:
                        latest.transcript ??
                        latest.transcriptPreview.map((line) => ({
                          source: line.startsWith("You:") ? "user" : "model",
                          text: line.replace(/^(You|Coach):\s*/, ""),
                        })),
                    });
                  }
                }}
              >
                Export PDF
              </button>
            </div>

            {rightTab === "feedback" && (
              <div className="panel-scroll">
                {pronunciationCount > 0 && (
                  <div className="pronunciation-summary">
                    <span>🗣️ Pronunciation insights this session:</span>
                    <strong>{pronunciationCount}</strong>
                  </div>
                )}

                {tips.length === 0 ? (
                  <p className="empty-state">
                    Grammar, phrasing, and pronunciation analysis will appear
                    here automatically as you speak—with a{" "}
                    <strong>Listen</strong> button to hear the right
                    pronunciation.
                  </p>
                ) : (
                  <div className="tips-stack">
                    {tips.map((tip) => (
                      <div key={tip.id} className="tip-card">
                        <div className="tip-card-top">
                          <span className={`tip-badge ${tip.category}`}>
                            {tip.category}
                          </span>
                          <button
                            type="button"
                            className="listen-btn"
                            onClick={() => speakWord(tip.improved)}
                            title="Hear natural pronunciation"
                          >
                            🔊 Listen
                          </button>
                        </div>
                        <div className="tip-diff">
                          <span className="tip-original">{tip.original}</span>
                          <span className="tip-improved">{tip.improved}</span>
                        </div>
                        <p className="tip-explanation">{tip.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="focus-section">
                  <h3>Your Focus Areas</h3>
                  <ul className="focus-list">
                    {progress.focusAreas.map((area, i) => (
                      <li key={i}>{area}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {rightTab === "vocab" && (
              <div className="panel-scroll">
                {allVocab.length === 0 ? (
                  <p className="empty-state">
                    New English words and idioms you learn during practice will
                    be saved here automatically—with audio playback.
                  </p>
                ) : (
                  <div className="tips-stack">
                    {allVocab.map((v) => (
                      <div key={v.id} className="tip-card vocab-card">
                        <div className="tip-card-top">
                          <strong className="vocab-word">{v.word}</strong>
                          <button
                            type="button"
                            className="listen-btn"
                            onClick={() => speakWord(v.word)}
                          >
                            🔊 Listen
                          </button>
                        </div>
                        <p className="vocab-meaning">{v.meaning}</p>
                        <p className="vocab-example">"{v.example}"</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {rightTab === "grammar" && (
              <div className="panel-scroll">
                <div className="grammar-toolbar">
                  <input
                    type="text"
                    placeholder="Search tense or example (e.g. Past, don't, will)..."
                    value={grammarQuery}
                    onChange={(e) => setGrammarQuery(e.target.value)}
                  />
                  <div className="grammar-filters">
                    {(
                      [
                        "All",
                        "Present",
                        "Past",
                        "Future",
                        "Past Future",
                      ] as const
                    ).map((g) => (
                      <button
                        key={g}
                        type="button"
                        className={`topic-chip ${grammarFilter === g ? "active" : ""}`}
                        onClick={() => setGrammarFilter(g)}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="tips-stack">
                  {SIXTEEN_TENSES.filter((t) => {
                    const matchesGroup =
                      grammarFilter === "All" || t.group === grammarFilter;
                    const q = grammarQuery.trim().toLowerCase();
                    const matchesQuery =
                      !q ||
                      t.name.toLowerCase().includes(q) ||
                      t.whenToUse.toLowerCase().includes(q) ||
                      t.examples.positive.toLowerCase().includes(q) ||
                      t.examples.negative.toLowerCase().includes(q);
                    return matchesGroup && matchesQuery;
                  }).map((tense) => (
                    <div key={tense.id} className="tip-card grammar-card">
                      <div className="tip-card-top">
                        <span className="tip-badge">
                          #{tense.id} · {tense.group}
                        </span>
                        <div className="grammar-actions">
                          <button
                            type="button"
                            className="listen-btn"
                            onClick={() => speakWord(tense.examples.positive)}
                            title="Hear example"
                          >
                            🔊 Listen
                          </button>
                          <button
                            type="button"
                            className="listen-btn try-tense-btn"
                            disabled={connectionState !== "idle"}
                            onClick={() => {
                              setMode("targeted_drill");
                              setCustomTopic(tense.practiceTopic);
                            }}
                            title="Load this tense as your practice topic"
                          >
                            Practice
                          </button>
                        </div>
                      </div>
                      <strong className="grammar-title">{tense.name}</strong>
                      <code className="grammar-formula">{tense.formula}</code>
                      <p className="tip-explanation">{tense.whenToUse}</p>
                      <div className="grammar-examples">
                        <div>
                          <span className="ex-tag pos">+</span>{" "}
                          {tense.examples.positive}
                        </div>
                        <div>
                          <span className="ex-tag neg">−</span>{" "}
                          {tense.examples.negative}
                        </div>
                        <div>
                          <span className="ex-tag q">?</span>{" "}
                          {tense.examples.question}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {rightTab === "movies" && (
              <div className="panel-scroll">
                <div className="movie-toolbar">
                  <select
                    value={movieGenre}
                    onChange={(e) => setMovieGenre(e.target.value)}
                    aria-label="Movie Genre"
                  >
                    <option value="Any">Any Genre</option>
                    <option value="Comedy">Comedy</option>
                    <option value="Drama">Drama</option>
                    <option value="Animation">Animation</option>
                    <option value="Workplace / Career">
                      Workplace / Career
                    </option>
                    <option value="Sci-Fi">Sci-Fi</option>
                  </select>
                  <button
                    type="button"
                    className="primary btn-small"
                    onClick={generateMovies}
                    disabled={loadingMovies}
                  >
                    {loadingMovies
                      ? "Generating..."
                      : "Recommend Movies (with Spoilers)"}
                  </button>
                </div>

                {movies.length === 0 ? (
                  <p className="empty-state">
                    Pick a genre and click{" "}
                    <strong>Recommend Movies (with Spoilers)</strong> to get
                    AI-curated films &amp; series for learning English, complete
                    with full spoilers and useful phrases!
                  </p>
                ) : (
                  <div className="tips-stack">
                    {movies.map((m, idx) => {
                      const spoilerOpen = Boolean(openSpoilers[idx]);
                      return (
                        <div key={idx} className="tip-card">
                          <div className="tip-card-top">
                            <span className="tip-badge">
                              🎬 {m.genre} · {m.level}
                            </span>
                            <button
                              type="button"
                              className="listen-btn try-tense-btn"
                              disabled={connectionState !== "idle"}
                              onClick={() => {
                                setMode("free_chat");
                                setCustomTopic(
                                  `Discussing the movie "${m.title}" (${m.year})`,
                                );
                              }}
                            >
                              Discuss Movie
                            </button>
                          </div>
                          <strong className="grammar-title">
                            {m.title} ({m.year})
                          </strong>
                          <p className="tip-explanation">
                            {m.whyGoodForEnglish}
                          </p>

                          {m.usefulPhrases?.length > 0 && (
                            <div className="movie-phrases">
                              {m.usefulPhrases.map((p, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  className="listen-btn"
                                  onClick={() => speakWord(p)}
                                  title="Click to hear pronunciation"
                                >
                                  🔊 "{p}"
                                </button>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            className="spoiler-toggle"
                            onClick={() =>
                              setOpenSpoilers((prev) => ({
                                ...prev,
                                [idx]: !spoilerOpen,
                              }))
                            }
                          >
                            {spoilerOpen
                              ? "Hide Spoiler ▲"
                              : "Show Full Spoiler ▼"}
                          </button>
                          {spoilerOpen && (
                            <p className="spoiler-box">{m.spoilerSummary}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {rightTab === "history" && (
              <div className="panel-scroll">
                {progress.sessions.length === 0 ? (
                  <p className="empty-state">
                    No saved sessions yet. After speaking, click{" "}
                    <strong>End &amp; Save</strong> to save your transcript and
                    export it as a PDF here.
                  </p>
                ) : (
                  <div className="history-cards">
                    {progress.sessions.map((s) => {
                      const isOpen = expandedSessionId === s.id;
                      return (
                        <div key={s.id} className="history-card">
                          <button
                            type="button"
                            className="history-toggle"
                            onClick={() =>
                              setExpandedSessionId(isOpen ? null : s.id)
                            }
                          >
                            <span>
                              <strong>{MODE_LABELS[s.mode] ?? s.mode}</strong>
                              {s.topic ? ` · ${s.topic}` : ""}
                            </span>
                            <span className="history-meta">
                              {new Date(s.endedAt).toLocaleString()} ·{" "}
                              {s.tipsCount} tip{s.tipsCount === 1 ? "" : "s"}{" "}
                              {isOpen ? "▲" : "▼"}
                            </span>
                          </button>

                          {isOpen && (
                            <div className="history-details">
                              {s.transcript && s.transcript.length > 0 ? (
                                <div className="history-transcript">
                                  {s.transcript.map((line, idx) => (
                                    <p key={idx} className="history-line">
                                      <strong>
                                        {line.source === "user"
                                          ? "You"
                                          : "Coach"}
                                        :
                                      </strong>{" "}
                                      {line.text}
                                    </p>
                                  ))}
                                </div>
                              ) : (
                                <div className="history-transcript">
                                  {s.transcriptPreview.map((line, idx) => (
                                    <p key={idx} className="history-line">
                                      {line}
                                    </p>
                                  ))}
                                </div>
                              )}

                              {s.tips.length > 0 && (
                                <div className="history-tips">
                                  {s.tips.map((t) => (
                                    <div key={t.id} className="history-tip">
                                      <span className="tip-original">
                                        {t.original}
                                      </span>{" "}
                                      →{" "}
                                      <span className="tip-improved">
                                        {t.improved}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="history-actions">
                                <button
                                  type="button"
                                  className="btn-small"
                                  onClick={() =>
                                    exportSessionPdf({
                                      modeLabel: MODE_LABELS[s.mode] ?? s.mode,
                                      topic: s.topic,
                                      dateIso: s.endedAt,
                                      focusAreas: progress.focusAreas,
                                      tips: s.tips,
                                      vocabulary: s.vocabulary ?? [],
                                      transcript:
                                        s.transcript ??
                                        s.transcriptPreview.map((line) => ({
                                          source: line.startsWith("You:")
                                            ? "user"
                                            : "model",
                                          text: line.replace(
                                            /^(You|Coach):\s*/,
                                            "",
                                          ),
                                        })),
                                    })
                                  }
                                >
                                  Export Summary (PDF)
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </main>
      </div>

      {showGuide && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="SpeakFlow User Guide"
          onClick={() => setShowGuide(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header-row">
              <h2>SpeakFlow User Guide</h2>
              <button
                type="button"
                className="btn-small"
                onClick={() => setShowGuide(false)}
              >
                Close ✕
              </button>
            </div>

            <div className="guide-body">
              <section className="guide-section">
                <h3>1. Quick Start (3 Steps)</h3>
                <ol className="guide-list">
                  <li>
                    Choose a <strong>Practice Mode</strong>,{" "}
                    <strong>Thinking Pause</strong> (2.2s–3.5s recommended), and
                    optional <strong>Quick Topic</strong>.
                  </li>
                  <li>
                    Click <strong>Start Voice Practice</strong> and allow
                    microphone access. Your speech appears on the{" "}
                    <strong>right</strong>; SpeakFlow Coach replies on the{" "}
                    <strong>left</strong>.
                  </li>
                  <li>
                    Click <strong>End &amp; Save</strong> when finished to store
                    your transcript, tips, and vocabulary in{" "}
                    <strong>History</strong>.
                  </li>
                </ol>
              </section>

              <section className="guide-section">
                <h3>2. Features That Help You Speak Without Pressure</h3>
                <ul className="guide-list">
                  <li>
                    <strong>Hold Mic (Push-to-Talk):</strong> Turn{" "}
                    <em>Hold Mic: ON</em> to keep your mic muted while you
                    think. Hold <strong>Hold to Speak</strong> (or{" "}
                    <strong>Spacebar</strong>) only while talking.
                  </li>
                  <li>
                    <strong>English-Only Coach:</strong> Even if you use an
                    Indonesian word when stuck, the coach stays in English,
                    gives you the natural phrase, and keeps the topic going.
                  </li>
                  <li>
                    <strong>Feedback &amp; Pronunciation:</strong> Grammar,
                    phrasing, and pronunciation tips appear silently in the{" "}
                    <strong>Feedback</strong> tab with a{" "}
                    <strong>🔊 Listen</strong> button.
                  </li>
                  <li>
                    <strong>Vocab &amp; Grammar (16):</strong> New words save
                    automatically to <strong>Vocab</strong>, and{" "}
                    <strong>Grammar (16)</strong> lets you search all 16 tenses
                    and click <strong>Practice</strong> to drill any tense.
                  </li>
                  <li>
                    <strong>Movies (with Spoilers) &amp; PDF Export:</strong>{" "}
                    Generate English-learning movie picks with spoilers in the{" "}
                    <strong>Movies</strong> tab, and click{" "}
                    <strong>Export PDF</strong> anytime to download a clean
                    study report.
                  </li>
                </ul>
              </section>

              <section className="guide-section">
                <h3>3. 10-Minute Daily Routine</h3>
                <p className="guide-note">
                  <strong>2 min:</strong> Warm up on a Quick Topic with Hold Mic
                  ON → <strong>5 min:</strong> Complete one Roleplay scenario →{" "}
                  <strong>3 min:</strong> Review Feedback &amp; Vocab, click
                  Listen on new phrases, and End &amp; Save.
                </p>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
