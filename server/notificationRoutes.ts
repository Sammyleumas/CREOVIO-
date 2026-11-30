import { Router, type NextFunction, type Request, type Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getEmailProviderStatus } from './emailService.ts';
import {
  getUserNotificationPreferences,
  normalizeCategoryPreferences,
  type NotificationCategory,
} from './notificationService.ts';
import { resolveWorkspaceMemberContext } from './teamAuth.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_CATEGORIES = new Set<NotificationCategory>([
  'project',
  'file',
  'collaboration',
  'team',
  'client',
  'security',
]);

export interface NotificationAuthRequest extends Request {
  authToken?: string;
  authUser?: {
    id: string;
    email: string;
  };
}

interface NotificationRouterDeps {
  getSupabaseForRequest: (req: NotificationAuthRequest) => SupabaseClient | null;
  requireSupabaseUser: (
    req: NotificationAuthRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

export function createNotificationRouter({
  getSupabaseForRequest,
  requireSupabaseUser,
}: NotificationRouterDeps) {
  const router = Router();

  // ---------------------------------------------------------------------------
  // GET /api/notifications (Creator / Team Member unified notification center)
  // ---------------------------------------------------------------------------
  router.get(
    '/notifications',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const categoryFilter = String(req.query.category || 'all').trim();
      const unreadOnly = String(req.query.unreadOnly || '') === 'true';
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));
      const offset = Math.max(0, Number(req.query.offset || 0));

      let listQuery = client
        .from('notifications')
        .select('*')
        .eq('user_id', req.authUser.id)
        .is('dismissed_at', null)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (categoryFilter !== 'all' && ALLOWED_CATEGORIES.has(categoryFilter as NotificationCategory)) {
        listQuery = listQuery.eq('category', categoryFilter);
      }
      if (unreadOnly) {
        listQuery = listQuery.is('read_at', null);
      }

      const [{ data: rows, error }, { data: allActiveRows }] = await Promise.all([
        listQuery,
        client
          .from('notifications')
          .select('id, category, read_at')
          .eq('user_id', req.authUser.id)
          .is('dismissed_at', null)
          .limit(400),
      ]);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      const categoryCounts: Record<string, number> = {
        all: (allActiveRows ?? []).length,
        project: 0,
        file: 0,
        collaboration: 0,
        team: 0,
        client: 0,
        security: 0,
      };
      let unreadCount = 0;

      for (const item of allActiveRows ?? []) {
        if (!item.read_at) unreadCount += 1;
        const cat = String(item.category || 'project');
        if (cat in categoryCounts) {
          categoryCounts[cat] += 1;
        }
      }

      res.json({
        notifications: rows ?? [],
        unreadCount,
        categoryCounts,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/notifications/:notificationId/read
  // ---------------------------------------------------------------------------
  router.post(
    '/notifications/:notificationId/read',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const notificationId = String(req.params.notificationId || '').trim();
      if (!UUID_RE.test(notificationId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }

      const { error } = await client
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('user_id', req.authUser.id);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ ok: true });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/notifications/read-all
  // ---------------------------------------------------------------------------
  router.post(
    '/notifications/read-all',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'all';

      let query = client
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', req.authUser.id)
        .is('read_at', null);

      if (category !== 'all' && ALLOWED_CATEGORIES.has(category as NotificationCategory)) {
        query = query.eq('category', category);
      }

      const { error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ ok: true });
    }
  );

  // ---------------------------------------------------------------------------
  // DELETE /api/notifications/:notificationId (Dismiss notification)
  // ---------------------------------------------------------------------------
  router.delete(
    '/notifications/:notificationId',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const notificationId = String(req.params.notificationId || '').trim();
      if (!UUID_RE.test(notificationId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }

      const { error } = await client
        .from('notifications')
        .update({ dismissed_at: new Date().toISOString(), read_at: new Date().toISOString() })
        .eq('id', notificationId)
        .eq('user_id', req.authUser.id);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ ok: true, dismissed: true });
    }
  );

  // ---------------------------------------------------------------------------
  // DELETE /api/client/notifications/:notificationId (Dismiss client portal notification)
  // ---------------------------------------------------------------------------
  router.delete(
    '/client/notifications/:notificationId',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const notificationId = String(req.params.notificationId || '').trim();
      if (!UUID_RE.test(notificationId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }

      const { error } = await client
        .from('client_notifications')
        .update({
          dismissed_at: new Date().toISOString(),
          is_read: true,
          read_at: new Date().toISOString(),
        })
        .eq('id', notificationId)
        .eq('user_id', req.authUser.id);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({ ok: true, dismissed: true });
    }
  );

  // ---------------------------------------------------------------------------
  // GET & PUT /api/notification-preferences
  // ---------------------------------------------------------------------------
  router.get(
    '/notification-preferences',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const preferences = await getUserNotificationPreferences(client, req.authUser.id);
      res.json({
        preferences,
        emailProvider: getEmailProviderStatus(),
      });
    }
  );

  router.put(
    '/notification-preferences',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      const emailEnabled =
        typeof req.body?.email_enabled === 'boolean' ? req.body.email_enabled : true;
      const inAppEnabled =
        typeof req.body?.in_app_enabled === 'boolean' ? req.body.in_app_enabled : true;
      const categoryPreferences = normalizeCategoryPreferences(req.body?.category_preferences);

      const { data: saved, error } = await client
        .from('notification_preferences')
        .upsert(
          {
            user_id: req.authUser.id,
            workspace_id: memberCtx?.workspaceId ?? null,
            email_enabled: emailEnabled,
            in_app_enabled: inAppEnabled,
            category_preferences: categoryPreferences,
          },
          { onConflict: 'user_id' }
        )
        .select('*')
        .single();

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        preferences: {
          email_enabled: saved.email_enabled,
          in_app_enabled: saved.in_app_enabled,
          category_preferences: normalizeCategoryPreferences(saved.category_preferences),
        },
      });
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/email-logs (Workspace Owner/Admin audit of transactional emails)
  // ---------------------------------------------------------------------------
  router.get(
    '/email-logs',
    requireSupabaseUser,
    async (req: NotificationAuthRequest, res: Response) => {
      const client = getSupabaseForRequest(req);
      if (!client || !req.authUser) {
        res.status(503).json({ error: 'Supabase client unavailable.' });
        return;
      }

      const memberCtx = await resolveWorkspaceMemberContext(client, req.authUser.id);
      if (!memberCtx || !memberCtx.canManageTeam) {
        res.status(403).json({
          error: 'Only workspace owners and admins can inspect transactional email logs.',
        });
        return;
      }

      const { data: logs, error } = await client
        .from('email_notification_logs')
        .select('*')
        .eq('workspace_id', memberCtx.workspaceId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      res.json({
        logs: logs ?? [],
        emailProvider: getEmailProviderStatus(),
      });
    }
  );

  return router;
}
