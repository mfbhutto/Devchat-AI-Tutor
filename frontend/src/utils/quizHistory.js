const STORAGE_KEY = "devchat_quiz_history";
const MAX_ENTRIES = 50;

export function loadQuizHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuizResult(result) {
  const history = loadQuizHistory();
  const entry = {
    id: crypto.randomUUID(),
    completedAt: new Date().toISOString(),
    score: result.score,
    total: result.total,
    missedTopics: result.missedTopics,
    answers: result.answers,
  };

  const next = [entry, ...history].slice(0, MAX_ENTRIES);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return entry;
}

export function clearQuizHistory() {
  localStorage.removeItem(STORAGE_KEY);
}
