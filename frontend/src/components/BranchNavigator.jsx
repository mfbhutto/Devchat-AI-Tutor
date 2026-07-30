/**
 * Branch navigator — left/right arrows with "1/2" indicator (ChatGPT-style).
 */
export default function BranchNavigator({ branchInfo, onPrev, onNext, disabled }) {
  if (!branchInfo || branchInfo.total <= 1) return null;

  const { index, total } = branchInfo;

  return (
    <div className="flex items-center gap-1 mt-1.5 select-none">
      <button
        type="button"
        onClick={onPrev}
        disabled={disabled || index <= 1}
        className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors"
        title="Previous version"
        aria-label="Previous version"
      >
        <ChevronLeft />
      </button>
      <span className="text-[11px] text-text-muted font-mono tabular-nums min-w-[2rem] text-center">
        {index}/{total}
      </span>
      <button
        type="button"
        onClick={onNext}
        disabled={disabled || index >= total}
        className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors"
        title="Next version"
        aria-label="Next version"
      >
        <ChevronRight />
      </button>
    </div>
  );
}

function ChevronLeft() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}
