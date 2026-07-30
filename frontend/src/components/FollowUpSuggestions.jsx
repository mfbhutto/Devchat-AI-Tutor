import { useState, useEffect, useRef } from "react";
import { API_URL, buildAuthHeaders } from "../utils/api.js";

/**
 * FollowUpSuggestions
 * Appears below the last assistant message after streaming completes.
 * Fetches 3 follow-up questions from the backend and shows them as clickable chips.
 */
export default function FollowUpSuggestions({ userMessage, assistantMessage, onSelect }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const fetchedRef = useRef(false); // prevent double-fetch in StrictMode

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    async function fetchSuggestions() {
      try {
        setLoading(true);
        const res = await fetch(`${API_URL}/api/chat/suggestions`, {
          method: "POST",
          headers: buildAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ userMessage, assistantMessage }),
        });

        if (!res.ok) throw new Error("Failed to fetch suggestions");

        const data = await res.json();

        if (data.suggestions?.length > 0) {
          setSuggestions(data.suggestions);
        } else {
          setError(true);
        }
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    }

    fetchSuggestions();
  }, [userMessage, assistantMessage]);

  // Don't render anything on error — fail silently
  if (error) return null;

  return (
    <div className="mt-3 ml-11">
      {loading ? (
        // Skeleton loading chips
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-7 rounded-full bg-surface-hover animate-pulse"
              style={{ width: `${100 + i * 30}px` }}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-text-muted text-xs mb-2">Continue learning:</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((suggestion, i) => (
              <button
                key={i}
                onClick={() => onSelect(suggestion)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-surface-border bg-surface-message hover:border-brand/50 hover:bg-surface-hover text-text-secondary hover:text-text-primary text-xs transition-all duration-150 text-left"
              >
                <SparkleIcon />
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SparkleIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-brand">
      <path d="M12 2L9 9H2l5.5 4-2 7L12 16l6.5 4-2-7L22 9h-7z" />
    </svg>
  );
}