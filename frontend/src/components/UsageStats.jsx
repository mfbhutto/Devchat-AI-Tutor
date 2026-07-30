import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../utils/api.js";

function formatTokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatCost(usd) {
  if (usd === 0) return "$0.00";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export default function UsageStats() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState(null);

  const fetchStats = useCallback(async () => {
    try {
      const data = await apiFetch("/api/usage");
      setStats(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    const onUsageUpdated = (e) => {
      if (e.detail) setStats(e.detail);
      else fetchStats();
    };
    window.addEventListener("devchat:usage-updated", onUsageUpdated);
    return () => window.removeEventListener("devchat:usage-updated", onUsageUpdated);
  }, [fetchStats]);

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const data = await apiFetch("/api/usage/reset", { method: "POST" });
      setStats(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setResetting(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="rounded-lg border border-surface-border bg-surface/50 px-3 py-2">
        <p className="text-text-muted text-[10px]">Loading usage…</p>
      </div>
    );
  }

  if (error && !stats) {
    return (
      <div className="rounded-lg border border-surface-border bg-surface/50 px-3 py-2">
        <p className="text-red-400 text-[10px]">{error}</p>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="rounded-lg border border-surface-border bg-surface/50 px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-text-secondary text-[10px] font-medium uppercase tracking-wide">
          Token usage
        </p>
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting}
          className="text-[10px] text-text-muted hover:text-text-primary disabled:opacity-50 transition-colors"
          title="Reset all usage stats"
        >
          {resetting ? "Resetting…" : "Reset"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <Stat label="Today" value={formatTokens(stats.today.total_tokens)} />
        <Stat label="Est. cost" value={formatCost(stats.today.estimated_cost_usd)} accent />
        <Stat label="All time" value={formatTokens(stats.allTime.total_tokens)} />
        <Stat label="Est. total" value={formatCost(stats.allTime.estimated_cost_usd)} accent />
      </div>

      <p className="text-text-muted text-[9px] leading-snug">
        In: {formatTokens(stats.today.prompt_tokens)} · Out: {formatTokens(stats.today.completion_tokens)}
        {stats.lastModel ? ` · ${stats.lastModel.split("/").pop()}` : ""}
      </p>
      <p className="text-text-muted text-[9px] italic leading-snug">
        Paid-tier estimate for reference (Groq free tier = $0).
      </p>
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div>
      <p className="text-text-muted text-[9px]">{label}</p>
      <p className={`font-mono tabular-nums ${accent ? "text-brand" : "text-text-primary"}`}>
        {value}
      </p>
    </div>
  );
}
