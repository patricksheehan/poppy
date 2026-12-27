/** GETs JSON. Errors name the host only, because URLs carry API keys. */
export async function getJson(url: URL, timeoutMs = 15_000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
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
