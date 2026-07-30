import { modKeyLabel } from "../hooks/useKeyboardShortcuts.js";

export default function ShortcutsModal({ onClose }) {
  const mod = modKeyLabel();

  const shortcuts = [
    { keys: `${mod} K`, description: "New conversation" },
    { keys: `${mod} /`, description: "Show keyboard shortcuts" },
    { keys: "Esc", description: "Stop generating (while streaming)" },
    {
      keys: `${mod} F`,
      description: "Focus conversation search (or message input if search unavailable)",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-surface-border bg-surface-sidebar shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 pt-6 pb-2">
          <div>
            <h2 id="shortcuts-title" className="text-lg font-semibold text-text-primary">
              Keyboard shortcuts
            </h2>
            <p className="text-sm text-text-muted mt-1">
              Shortcuts are disabled while typing a message (except Esc).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <ul className="px-6 py-4 space-y-3">
          {shortcuts.map(({ keys, description }) => (
            <li
              key={keys}
              className="flex items-center justify-between gap-4 text-sm"
            >
              <span className="text-text-secondary">{description}</span>
              <kbd className="flex-shrink-0 px-2 py-1 rounded-md border border-surface-border bg-surface-input text-text-primary text-xs font-mono">
                {keys}
              </kbd>
            </li>
          ))}
        </ul>

        <div className="px-6 pb-6">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
