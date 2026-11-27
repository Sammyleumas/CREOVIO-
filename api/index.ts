import type { Request, Response } from 'express';
import { createApiApp } from '../server.ts';

let cachedApp: Awaited<ReturnType<typeof createApiApp>> | null = null;

export default async function handler(req: Request, res: Response) {
  if (!cachedApp) {
    cachedApp = await createApiApp();
  }
  return cachedApp(req, res);
}
