import type { Request, Response } from 'express';
import { createApiApp } from '../server.ts';

let cachedApp: Awaited<ReturnType<typeof createApiApp>> | null = null;

export default async function handler(req: Request, res: Response) {
  if (typeof req.url === 'string' && req.url.includes('__vercel_path=')) {
    const parsed = new URL(req.url, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__vercel_path');
    parsed.searchParams.delete('__vercel_path');
    if (rewrittenPath !== null && parsed.pathname.startsWith('/api/index')) {
      const normalizedSubpath = rewrittenPath.replace(/^\/+/, '');
      parsed.pathname = normalizedSubpath ? `/api/${normalizedSubpath}` : '/api';
    }
    const qs = parsed.searchParams.toString();
    req.url = `${parsed.pathname}${qs ? `?${qs}` : ''}`;
  }

  if (!cachedApp) {
    cachedApp = await createApiApp();
  }
  return cachedApp(req, res);
}
