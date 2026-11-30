import express from 'express';
import {
  formatGeminiErrorResponse,
  generateAgentChatReply,
  generateAgentSpeech,
  sanitizeTelemetry,
  type ChatMessageInput,
} from './services/agentService.ts';
import {
  ALLOWED_INTERVALS,
  ALLOWED_SYMBOLS,
  fetchBinancePairDetail,
  fetchLiveMarketTickers,
} from './services/marketService.ts';
import {fetchLiveSquareFeed} from './services/squareFeedService.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  let lastPrune = Date.now();

  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const now = Date.now();
    if (now - lastPrune > windowMs || buckets.size > 2000) {
      for (const [key, entry] of buckets) {
        if (entry.resetAt <= now) {
          buckets.delete(key);
        }
      }
      lastPrune = now;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(clientIp);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientIp, {count: 1, resetAt: now + windowMs});
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          'Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu beberapa detik.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    next();
  });

  app.use(express.json({limit: '256kb'}));

  const marketRateLimit = createRateLimiter(120, 60_000);
  const agentRateLimit = createRateLimiter(24, 60_000);

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ok: true, status: 'healthy', timestamp: Date.now()});
  });

  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send('ok');
  });

  app.get('/api/market/prices', marketRateLimit, async (_req, res) => {
    try {
      const data = await fetchLiveMarketTickers();
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res.status(500).json({error: 'Gagal memuat harga pasar.'});
    }
  });

  app.get('/api/market/detail', marketRateLimit, async (req, res) => {
    const rawSymbol =
      typeof req.query.symbol === 'string'
        ? req.query.symbol.trim().toUpperCase()
        : 'BTCUSDT';
    const rawInterval =
      typeof req.query.interval === 'string'
        ? req.query.interval.trim()
        : '15m';

    if (
      (req.query.symbol !== undefined && !ALLOWED_SYMBOLS.has(rawSymbol)) ||
      (req.query.interval !== undefined && !ALLOWED_INTERVALS.has(rawInterval))
    ) {
      res.status(400).json({error: 'Parameter simbol atau interval tidak valid.'});
      return;
    }

    try {
      const data = await fetchBinancePairDetail(rawSymbol, rawInterval);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res
        .status(500)
        .json({error: 'Gagal memuat detail orderbook & grafik.'});
    }
  });

  app.get('/api/square/feed', marketRateLimit, async (req, res) => {
    try {
      const force = req.query.refresh === '1';
      const data = await fetchLiveSquareFeed(force);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res
        .status(500)
        .json({error: 'Gagal memuat feed berita Binance & kripto.'});
    }
  });

  app.post('/api/agent/chat', agentRateLimit, async (req, res) => {
    try {
      if (!isPlainObject(req.body)) {
        res.status(400).json({error: 'Format permintaan tidak valid.'});
        return;
      }

      const sanitizedTelemetry = sanitizeTelemetry(req.body.telemetry);
      if (!sanitizedTelemetry) {
        res.status(400).json({
          error: 'Data telemetri akun tidak lengkap atau tidak valid.',
        });
        return;
      }

      const mode = req.body.mode === 'greeting' ? 'greeting' : 'chat';
      const rawMessages = Array.isArray(req.body.messages)
        ? req.body.messages
        : [];
      const historyMessages: ChatMessageInput[] = rawMessages
        .slice(-20)
        .flatMap((item): ChatMessageInput[] => {
          if (!isPlainObject(item) || typeof item.text !== 'string') return [];
          const trimmedText = item.text.trim().slice(0, 1500);
          if (!trimmedText) return [];
          return [
            {
              role: item.role === 'assistant' ? 'assistant' : 'user',
              text: trimmedText,
            },
          ];
        });

      const result = await generateAgentChatReply({
        mode,
        messages: historyMessages,
        telemetry: sanitizedTelemetry,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({error: result.error});
        return;
      }

      res.json({reply: result.reply});
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const formatted = formatGeminiErrorResponse(errMsg);
      res.status(formatted.statusCode).json({error: formatted.message});
    }
  });

  app.post('/api/agent/tts', agentRateLimit, async (req, res) => {
    try {
      if (!isPlainObject(req.body) || typeof req.body.text !== 'string') {
        res.status(400).json({
          error: 'Teks untuk voice briefing harus berupa string yang valid.',
        });
        return;
      }

      const rawText = req.body.text.trim();
      if (!rawText || rawText.length > 2000) {
        res.status(400).json({
          error:
            'Panjang teks voice briefing harus antara 1 hingga 2000 karakter.',
        });
        return;
      }

      const result = await generateAgentSpeech(rawText);
      if (!result.ok) {
        res.status(result.statusCode).json({error: result.error});
        return;
      }

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
      });
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const formatted = formatGeminiErrorResponse(errMsg);
      res.status(formatted.statusCode).json({error: formatted.message});
    }
  });

  // Always return JSON for unmatched or errored /api/* requests (never HTML fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'Endpoint API tidak ditemukan.'});
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const isPayloadOrJsonError =
          err instanceof SyntaxError ||
          (typeof err === 'object' &&
            err !== null &&
            'type' in err &&
            ((err as {type?: unknown}).type === 'entity.parse.failed' ||
              (err as {type?: unknown}).type === 'entity.too.large'));
        if (isPayloadOrJsonError) {
          res.status(400).json({error: 'Payload JSON tidak valid atau terlalu besar.'});
          return;
        }
        res.status(500).json({error: 'Terjadi kesalahan internal pada server.'});
        return;
      }
      next(err);
    }
  );

  return app;
}
