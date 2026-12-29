import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Check,
  Loader2,
  MessageSquare,
  Minus,
  Send,
  Trash2,
  X
} from "lucide-react";
import { fetchAssistantStatus, sendAssistantChat } from "../api";
import type { AppPage, ChatAction, ChatHistoryItem, GroupFilter, OrbitRegime } from "../types";

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  action?: ChatAction | null;
  actionStatus?: "pending" | "confirmed" | "cancelled";
}

interface AssistantChatbotProps {
  currentPage: AppPage;
  currentOrbit: OrbitRegime;
  currentGroup: GroupFilter;
  onConfirmAction: (action: ChatAction) => void;
}

const INTRO_MESSAGE: UiMessage = {
  id: "intro",
  role: "assistant",
  content:
    "Hi! I'm the Space Trace Assistant. Tell me what you want in plain English (typos are fine) — I'll ask you to confirm before running any action:\n• Find & track a satellite by name or NORAD ID\n• Filter by orbit (LEO, MEO, GEO, HEO) & group (Weather, Science, GNSS, Stations, Starlink…)\n• Remove all filters / reset view\n• Find the 10 closest satellites above any location"
};

const QUICK_PROMPTS = [
  "Show weather satellites in low orbit",
  "Find satellites above Ameerpet",
  "Track international space staton",
  "Remove all filters"
];

function actionBadgeLabel(type: ChatAction["type"]) {
  switch (type) {
    case "FILTER":
      return "FILTER";
    case "TRACK_SATELLITE":
      return "TRACK";
    case "SEARCH_SATELLITE":
      return "SEARCH";
    case "OVERHEAD_SEARCH":
      return "OVERHEAD";
    case "RESET_FILTERS":
      return "RESET";
    case "LOAD_STARLINK":
      return "STARLINK";
  }
}

export function AssistantChatbot({
  currentPage,
  currentOrbit,
  currentGroup,
  onConfirmAction
}: AssistantChatbotProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<UiMessage[]>([INTRO_MESSAGE]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchAssistantStatus()
      .then((status) => setConfigured(status.configured))
      .catch(() => setConfigured(null));
  }, []);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, messages, isSending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text
    };

    const history: ChatHistoryItem[] = messages
      .filter((msg) => msg.id !== "intro")
      .slice(-6)
      .map((msg) => ({ role: msg.role, content: msg.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput("");
    setIsSending(true);

    try {
      const response = await sendAssistantChat({
        message: text,
        history,
        currentPage,
        currentOrbit,
        currentGroup
      });
      setConfigured(response.configured);

      const assistantMsg: UiMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: response.reply,
        action: response.action,
        actionStatus: response.action ? "pending" : undefined
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: "Couldn't understand that request — please try again in a moment."
        }
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirm = (msgId: string, action: ChatAction) => {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === msgId ? { ...msg, actionStatus: "confirmed" } : msg))
    );
    onConfirmAction(action);
  };

  const handleCancel = (msgId: string) => {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === msgId ? { ...msg, actionStatus: "cancelled" } : msg))
    );
  };

  const handleClear = () => {
    setMessages([INTRO_MESSAGE]);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        className="chatbot-launcher"
        onClick={() => setIsOpen(true)}
        aria-label="Open Space Trace Assistant"
        title="Space Trace Assistant"
      >
        <MessageSquare size={20} />
        <span>Assistant</span>
        <span
          className={
            configured === false
              ? "status-dot offline"
              : configured === true
                ? "status-dot online"
                : "status-dot"
          }
        />
      </button>
    );
  }

  return (
    <section className="chatbot-panel" aria-label="Space Trace Assistant">
      <header className="chatbot-header">
        <div className="chatbot-title">
          <Bot size={18} />
          <div>
            <strong>Space Trace Assistant</strong>
            <small>
              {configured === false
                ? "Set GROQ_API_KEY"
                : configured === true
                  ? "Groq LLM ready"
                  : "Assistant"}
            </small>
          </div>
        </div>
        <div className="chatbot-header-actions">
          <button type="button" onClick={handleClear} title="Clear chat" aria-label="Clear chat">
            <Trash2 size={15} />
          </button>
          <button type="button" onClick={() => setIsOpen(false)} title="Minimize" aria-label="Minimize">
            <Minus size={16} />
          </button>
        </div>
      </header>

      <div className="chatbot-body">
        {messages.map((msg) => (
          <div key={msg.id} className={msg.role === "user" ? "chat-bubble user" : "chat-bubble assistant"}>
            <div className="chat-text">{msg.content}</div>

            {msg.id === "intro" && messages.length === 1 ? (
              <div className="chat-quick-prompts">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="chat-chip"
                    onClick={() => sendMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            ) : null}

            {msg.action ? (
              <div className={`action-confirm-card ${msg.actionStatus ?? "pending"}`}>
                <div className="action-confirm-top">
                  <span className="action-type-badge">{actionBadgeLabel(msg.action.type)}</span>
                  <strong>{msg.action.label}</strong>
                </div>

                {msg.action.type === "OVERHEAD_SEARCH" && msg.action.resolvedName ? (
                  <small className="action-detail">
                    {msg.action.resolvedName}
                    {typeof msg.action.latitude === "number" && typeof msg.action.longitude === "number"
                      ? ` (${msg.action.latitude.toFixed(4)}°, ${msg.action.longitude.toFixed(4)}°)`
                      : ""}
                  </small>
                ) : null}

                {msg.action.type === "TRACK_SATELLITE" && msg.action.satellite ? (
                  <small className="action-detail">
                    Group: {msg.action.satellite.groupName} · NORAD {msg.action.satellite.noradId}
                  </small>
                ) : null}

                {msg.actionStatus === "pending" ? (
                  <div className="action-confirm-buttons">
                    <button
                      type="button"
                      className="confirm-btn"
                      onClick={() => handleConfirm(msg.id, msg.action!)}
                    >
                      <Check size={14} />
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="cancel-btn"
                      onClick={() => handleCancel(msg.id)}
                    >
                      <X size={14} />
                      Cancel
                    </button>
                  </div>
                ) : msg.actionStatus === "confirmed" ? (
                  <div className="action-status-tag confirmed">
                    <Check size={13} />
                    Applied
                  </div>
                ) : (
                  <div className="action-status-tag cancelled">
                    <X size={13} />
                    Cancelled
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ))}

        {isSending ? (
          <div className="chat-bubble assistant typing">
            <Loader2 size={15} className="spin" />
            <span>Thinking...</span>
          </div>
        ) : null}
        <div ref={scrollEndRef} />
      </div>

      <form
        className="chatbot-input-row"
        onSubmit={(event) => {
          event.preventDefault();
          sendMessage();
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about satellites, orbits, or locations…"
          disabled={isSending}
        />
        <button type="submit" disabled={isSending || !input.trim()} aria-label="Send message">
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
