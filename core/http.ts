const TIMEOUT_MS = 15_000;

/** GETs JSON. Errors name the host only, because some URLs carry API keys. */
export async function getJson(url: URL, headers: Record<string, string> = {}): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`${url.hostname} ${explain(res.status)}`);
    // 511.org prefixes its JSON with a byte order mark, which JSON.parse rejects.
    const text = (await res.text()).replace(/^\uFEFF/, '');
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${url.hostname} did not return JSON`);
    }
  } catch (e) {
    if (controller.signal.aborted) throw new Error(`${url.hostname} timed out`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function explain(status: number): string {
  if (status === 401 || status === 403) return `rejected the API key (${status})`;
  if (status === 429) return 'rate limit reached (429)';
  return `returned an error (${status})`;
}
