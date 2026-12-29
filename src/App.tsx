import { useEffect, useRef, useState } from "react";
import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import { exportSessionPdf } from "./pdfExport";

type PracticeMode =
  | "free_chat"
  | "discord_hangout"
  | "job_interview"
  | "targeted_drill";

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

interface SessionRecord {
  id: string;
  mode: PracticeMode;
  topic?: string;
  startedAt: string;
  endedAt: string;
  tipsCount: number;
  tips: LanguageTip[];
  transcript?: TranscriptEntry[];
  transcriptPreview: string[];
}

interface ProgressData {
  focusAreas: string[];
  sessions: SessionRecord[];
}

const MODE_LABELS: Record<PracticeMode, string> = {
  free_chat: "Free Chat",
  discord_hangout: "Discord Speaking Partner",
  job_interview: "Job Interview",
  targeted_drill: "Targeted Pronunciation & Grammar Drill",
};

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

export default function App() {
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<PracticeMode>("free_chat");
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
  const [progress, setProgress] = useState<ProgressData>({
    focusAreas: [],
    sessions: [],
  });
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null,
  );
  const [rightTab, setRightTab] = useState<"feedback" | "history">("feedback");
  const [textDraft, setTextDraft] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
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
    setTips([]);
    setMuted(holdToTalk);
    setIsHoldingMic(false);

    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, customTopic, silenceDurationMs }),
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
            upsertTranscript(
              event.transcript_id,
              event.source ?? "model",
              event.text ?? "",
              false,
            );
          } else if (event.event_type === "output.transcript.delta") {
            upsertTranscript(
              event.transcript_id,
              event.source ?? "model",
              event.text ?? "",
              false,
            );
          } else if (event.event_type === "output.transcript.stop") {
            upsertTranscript(
              event.transcript_id,
              event.source ?? "model",
              event.text ?? "",
              event.transcription_type === "final",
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

    if (transcripts.length > 0 || tips.length > 0) {
      const record: SessionRecord = {
        id: interactionIdRef.current || crypto.randomUUID(),
        mode,
        topic: customTopic.trim() || undefined,
        startedAt: startedAtRef.current || new Date().toISOString(),
        endedAt: new Date().toISOString(),
        tipsCount: tips.length,
        tips,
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

  return (
    <div className="app-shell">
      <header className="header">
        <div>
          <h1>SpeakFlow — English Speaking Coach</h1>
          <p className="subtitle">
            Real-time voice conversation &amp; non-interrupting feedback powered
            by Gemini Live API
          </p>
        </div>
        <div className="status-pill">
          <span className={`status-dot ${connectionState}`} />
          {connectionState === "idle" && "Ready"}
          {connectionState === "connecting" && "Connecting..."}
          {connectionState === "connected" && "Live Voice Active"}
        </div>
      </header>

      {apiKeyConfigured === false && (
        <div className="banner">
          <strong>Setup needed:</strong> Copy <code>.env.example</code> to{" "}
          <code>.env</code> and add your <code>GEMINI_API_KEY</code> from Google
          AI Studio, then restart the server.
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
          <label htmlFor="topic-input">Topic (optional)</label>
          <input
            id="topic-input"
            type="text"
            placeholder="e.g., Talking with my Discord speaking partners"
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
              className="primary"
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
                End &amp; Save Session
              </button>
            </>
          )}
        </div>
      </section>

      <audio ref={audioRef} autoPlay playsInline hidden />

      <main className="main-grid">
        <section className="panel">
          <h2>Live Conversation</h2>
          <div className="transcript-list">
            {transcripts.length === 0 ? (
              <p className="empty-state">
                Press <strong>Start Voice Practice</strong> and start speaking.
                Your live transcript will appear here.
              </p>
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
          <div className="panel-header-row">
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
                aria-selected={rightTab === "history"}
                className={`tab-btn ${rightTab === "history" ? "active" : ""}`}
                onClick={() => setRightTab("history")}
              >
                History ({progress.sessions.length})
              </button>
            </div>
            <button
              type="button"
              className="btn-small"
              onClick={() => {
                const hasCurrent = transcripts.length > 0 || tips.length > 0;
                const latest = progress.sessions[0];
                if (hasCurrent || !latest) {
                  exportSessionPdf({
                    modeLabel: MODE_LABELS[mode],
                    topic: customTopic.trim() || undefined,
                    dateIso: new Date().toISOString(),
                    focusAreas: progress.focusAreas,
                    tips,
                    transcript: transcripts,
                  });
                } else {
                  exportSessionPdf({
                    modeLabel: MODE_LABELS[latest.mode] ?? latest.mode,
                    topic: latest.topic,
                    dateIso: latest.endedAt,
                    focusAreas: progress.focusAreas,
                    tips: latest.tips,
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

          {rightTab === "feedback" ? (
            <div className="panel-scroll">
              {tips.length === 0 ? (
                <p className="empty-state">
                  Grammar, phrasing, and pronunciation tips will appear here as
                  you speak—without interrupting your flow.
                </p>
              ) : (
                <div className="tips-stack">
                  {tips.map((tip) => (
                    <div key={tip.id} className="tip-card">
                      <span className="tip-badge">{tip.category}</span>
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
          ) : (
            <div className="panel-scroll">
              {progress.sessions.length === 0 ? (
                <p className="empty-state">
                  No saved sessions yet. After speaking, click{" "}
                  <strong>End &amp; Save Session</strong> to save your
                  transcript and export it as a PDF here.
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
                                      {line.source === "user" ? "You" : "Coach"}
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
  );
}
