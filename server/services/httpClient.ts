const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

export async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 4500,
  extraHeaders: Record<string, string> = {}
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'BossX-Masternode-MarketFeed/1.0',
        ...extraHeaders,
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const contentLen = Number.parseInt(
      response.headers.get('content-length') ?? '',
      10
    );
    if (Number.isFinite(contentLen) && contentLen > MAX_JSON_BYTES) {
      throw new Error('Response payload exceeds limit');
    }
    const raw = await response.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_JSON_BYTES) {
      throw new Error('Response payload exceeds limit');
    }
    return JSON.parse(raw) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchTextWithTimeout(
  url: string,
  timeoutMs = 7000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BossXSquare/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentLen = Number.parseInt(
      res.headers.get('content-length') ?? '',
      10
    );
    if (Number.isFinite(contentLen) && contentLen > MAX_TEXT_BYTES) {
      throw new Error('Response payload exceeds limit');
    }
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
      return text.slice(0, MAX_TEXT_BYTES);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
