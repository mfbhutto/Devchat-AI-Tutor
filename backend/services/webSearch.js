/**
 * Web search via Serper (Google results) — free tier at https://serper.dev
 * Set SERPER_API_KEY in backend/.env
 */

const SERPER_URL = "https://google.serper.dev/search";
const DEFAULT_NUM_RESULTS = 5;

export function isWebSearchConfigured() {
  return Boolean(process.env.SERPER_API_KEY?.trim());
}

/**
 * Run a web search and return normalized results.
 */
export async function webSearch(query) {
  const trimmed = String(query || "").trim();
  if (!trimmed) {
    return { success: false, error: "Empty search query", results: [] };
  }

  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "Web search is not configured (set SERPER_API_KEY in backend/.env)",
      results: [],
    };
  }

  try {
    const res = await fetch(SERPER_URL, {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: trimmed,
        num: DEFAULT_NUM_RESULTS,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        success: false,
        error: `Search API error (${res.status})${text ? `: ${text.slice(0, 120)}` : ""}`,
        results: [],
      };
    }

    const data = await res.json();
    const organic = Array.isArray(data.organic) ? data.organic : [];

    const results = organic.slice(0, DEFAULT_NUM_RESULTS).map((item) => ({
      title: item.title || "Untitled",
      url: item.link || item.url || "",
      snippet: item.snippet || item.description || "",
    }));

    return { success: true, query: trimmed, results };
  } catch (err) {
    return {
      success: false,
      error: err.name === "TimeoutError" ? "Search timed out" : err.message,
      results: [],
    };
  }
}

/**
 * Format search results for the LLM tool message.
 */
export function formatSearchResults(searchData) {
  if (!searchData.success) {
    return (
      `Web search could not be completed: ${searchData.error}\n` +
      "Answer the user using your existing knowledge. Mention that live web search was unavailable."
    );
  }

  if (!searchData.results.length) {
    return (
      `No web results were found for "${searchData.query}". ` +
      "Answer using your existing knowledge and note that no recent sources were found."
    );
  }

  const header = `Web search results for "${searchData.query}":\n`;
  const body = searchData.results
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.snippet}`.trim()
    )
    .join("\n\n");

  return `${header}\n${body}\n\nUse these sources to answer. Cite URLs when relevant.`;
}
