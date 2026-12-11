import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../src/serverApp.ts';

const app = createApiApp();

export default function handler(
  req: IncomingMessage & { url?: string; body?: unknown; _body?: boolean },
  res: ServerResponse,
) {
  if (req.url && req.url.startsWith('/api/index')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const targetRoute = parsed.searchParams.get('__route');
      if (targetRoute) {
        parsed.searchParams.delete('__route');
        const cleanPath = targetRoute.replace(/^\/+/, '');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
      }
    } catch {
      // keep req.url as-is
    }
  }

  // Vercel @vercel/node may pre-parse req.body without setting req._body = true
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        req.body = JSON.parse(req.body);
      } catch {
        // leave string body as-is if non-JSON
      }
    } else if (Buffer.isBuffer(req.body)) {
      try {
        req.body = JSON.parse(req.body.toString('utf8'));
      } catch {
        // leave buffer as-is
      }
    }
    req._body = true;
  }

  return app(req as never, res as never);
}
