import { useEffect, useMemo, useState } from "react";
import { FileSearch, MessageSquareQuote, Database } from "lucide-react";
import { API_URL } from "../utils/config";

function DocumentQA({ tasks = [], selectedTaskId = "", onSelectTaskId, refreshKey = 0 }) {
  const [question, setQuestion] = useState("");
  const [selectedAttachmentId, setSelectedAttachmentId] = useState("");
  const [loadingMode, setLoadingMode] = useState("");
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const [citations, setCitations] = useState([]);
  const [searchMatches, setSearchMatches] = useState([]);
  const [vectorInfo, setVectorInfo] = useState({ provider: "mongodb", totalChunks: 0 });

  useEffect(() => {
    let active = true;

    async function loadVectorStatus() {
      try {
        const response = await fetch(`${API_URL}/ai/vector-status`, {
          credentials: "include",
        });
        const result = await response.json();
        if (active && response.ok) {
          setVectorInfo({
            provider: result.provider || "mongodb",
            totalChunks: result.totalChunks || 0,
          });
        }
      } catch {
        // Keep default status if unavailable
      }
    }

    loadVectorStatus();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const tasksWithDocs = useMemo(
    () =>
      tasks.filter((task) =>
        (task.attachments || []).some((att) => att.vectorStatus === "indexed")
      ),
    [tasks]
  );

  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedTaskId),
    [tasks, selectedTaskId]
  );

  const availableAttachments = useMemo(() => {
    if (!selectedTask) return [];
    return (selectedTask.attachments || []).filter(
      (att) => att.vectorStatus === "indexed"
    );
  }, [selectedTask]);

  async function handleAsk(event) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;

    setLoadingMode("ask");
    setError("");
    setSearchMatches([]);

    try {
      const response = await fetch(`${API_URL}/ai/ask-documents`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          taskId: selectedTaskId || undefined,
          attachmentId: selectedAttachmentId || undefined,
          topK: 5,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to answer from documents");
      }

      setAnswer(result.answer || "");
      setCitations(result.citations || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMode("");
    }
  }

  async function handleSemanticSearch() {
    const trimmed = question.trim();
    if (!trimmed) {
      setError("Enter a question or keywords to search.");
      return;
    }

    setLoadingMode("search");
    setError("");
    setAnswer("");
    setCitations([]);

    try {
      const response = await fetch(`${API_URL}/ai/search-documents`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmed,
          taskId: selectedTaskId || undefined,
          attachmentId: selectedAttachmentId || undefined,
          topK: 5,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Semantic search failed");
      }

      setSearchMatches(result.matches || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMode("");
    }
  }

  return (
    <div className="document-qa-card" id="document-qa-panel">
      <div className="live-card-header">
        <div>
          <h2>Ask Questions on Attachment Documents</h2>
          <p className="qa-subtitle">
            Upload PDF, TXT, MD, CSV, or JSON files to any task and query them with RAG.
          </p>
        </div>

        <span className="vector-badge">
          <Database size={13} />
          {vectorInfo.provider === "pinecone" ? "Pinecone Vector DB" : "Mongo Vector DB"}
          {" · "}
          {vectorInfo.totalChunks} chunks
        </span>
      </div>

      <form onSubmit={handleAsk} className="qa-form">
        <div className="qa-controls">
          <div className="form-group">
            <label>Task Scope</label>
            <select
              value={selectedTaskId}
              onChange={(e) => {
                onSelectTaskId?.(e.target.value);
                setSelectedAttachmentId("");
              }}
            >
              <option value="">All My Indexed Documents ({tasksWithDocs.length} tasks)</option>
              {tasksWithDocs.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </div>

          {selectedTaskId && (
            <div className="form-group">
              <label>Document</label>
              <select
                value={selectedAttachmentId}
                onChange={(e) => setSelectedAttachmentId(e.target.value)}
              >
                <option value="">All Documents on Task ({availableAttachments.length})</option>
                {availableAttachments.map((att) => (
                  <option key={att._id} value={att._id}>
                    {att.originalName} ({att.indexedChunks} chunks)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="qa-input-row">
          <input
            type="text"
            placeholder="Ask a question about your attached documents..."
            value={question}
            maxLength={1000}
            onChange={(e) => setQuestion(e.target.value)}
          />

          <button
            type="submit"
            className="create-button"
            disabled={Boolean(loadingMode) || !question.trim()}
          >
            <MessageSquareQuote size={15} />
            {loadingMode === "ask" ? "Asking..." : "Ask AI"}
          </button>

          <button
            type="button"
            className="ai-button"
            onClick={handleSemanticSearch}
            disabled={Boolean(loadingMode) || !question.trim()}
          >
            <FileSearch size={15} />
            {loadingMode === "search" ? "Searching..." : "Vector Search"}
          </button>
        </div>
      </form>

      {error && <p className="error">{error}</p>}

      {answer && (
        <div className="qa-answer-box">
          <strong>Answer</strong>
          <p>{answer}</p>

          {citations.length > 0 && (
            <div className="qa-citations">
              <h4>Sources ({citations.length})</h4>
              {citations.map((cite) => (
                <div className="citation-item" key={cite.vectorId || cite.sourceNumber}>
                  <div className="citation-meta">
                    <span>
                      [Source {cite.sourceNumber}] {cite.fileName} (chunk #{cite.chunkIndex + 1})
                    </span>
                    <small>Similarity: {Math.round((cite.score || 0) * 100)}%</small>
                  </div>
                  <p>{cite.excerpt}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {searchMatches.length > 0 && (
        <div className="qa-citations">
          <h4>Top Semantic Vector Matches ({searchMatches.length})</h4>
          {searchMatches.map((match, idx) => (
            <div className="citation-item" key={match.vectorId || idx}>
              <div className="citation-meta">
                <span>
                  {match.fileName} (chunk #{match.chunkIndex + 1})
                </span>
                <small>Score: {Math.round((match.score || 0) * 100)}%</small>
              </div>
              <p>{match.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default DocumentQA;
