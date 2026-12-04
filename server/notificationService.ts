import type { SupabaseClient } from '@supabase/supabase-js';
import { sendTransactionalEmail, type EmailTemplateKey } from './emailService.ts';

export type NotificationCategory =
  | 'project'
  | 'file'
  | 'collaboration'
  | 'team'
  | 'client'
  | 'security';

export interface NotificationPreferenceConfig {
  email_enabled: boolean;
  in_app_enabled: boolean;
  category_preferences: Record<
    NotificationCategory,
    { email: boolean; in_app: boolean }
  >;
}

export function getDefaultNotificationPreferences(): NotificationPreferenceConfig {
  return {
    email_enabled: true,
    in_app_enabled: true,
    category_preferences: {
      project: { email: true, in_app: true },
      file: { email: true, in_app: true },
      collaboration: { email: true, in_app: true },
      team: { email: true, in_app: true },
      client: { email: true, in_app: true },
      security: { email: true, in_app: true },
    },
  };
}

export function normalizeCategoryPreferences(
  raw: unknown
): NotificationPreferenceConfig['category_preferences'] {
  const defaults = getDefaultNotificationPreferences().category_preferences;
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, { email?: unknown; in_app?: unknown }>;
  const categories: NotificationCategory[] = [
    'project',
    'file',
    'collaboration',
    'team',
    'client',
    'security',
  ];
  const merged = { ...defaults };
  for (const cat of categories) {
    if (cat === 'security') {
      // Critical security notifications remain enabled
      merged.security = { email: true, in_app: true };
      continue;
    }
    const entry = obj[cat];
    if (entry && typeof entry === 'object') {
      merged[cat] = {
        email: typeof entry.email === 'boolean' ? entry.email : defaults[cat].email,
        in_app: typeof entry.in_app === 'boolean' ? entry.in_app : defaults[cat].in_app,
      };
    }
  }
  return merged;
}

export async function getUserNotificationPreferences(
  client: SupabaseClient,
  userId: string
): Promise<NotificationPreferenceConfig> {
  const { data } = await client
    .from('notification_preferences')
    .select('email_enabled, in_app_enabled, category_preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) return getDefaultNotificationPreferences();
  return {
    email_enabled: typeof data.email_enabled === 'boolean' ? data.email_enabled : true,
    in_app_enabled: typeof data.in_app_enabled === 'boolean' ? data.in_app_enabled : true,
    category_preferences: normalizeCategoryPreferences(data.category_preferences),
  };
}

export function inferCategoryFromType(type: string): NotificationCategory {
  if (
    type.includes('team') ||
    type.includes('member') ||
    type.includes('role')
  ) {
    return 'team';
  }
  if (
    type.includes('security') ||
    type.includes('access_revoked') ||
    type.includes('download_permission')
  ) {
    return 'security';
  }
  if (
    type.includes('client') ||
    type.includes('invitation') ||
    type.includes('guest') ||
    type.includes('shared')
  ) {
    return 'client';
  }
  if (
    type.includes('file') ||
    type.includes('deliverable') ||
    type.includes('download') ||
    type.includes('version')
  ) {
    return 'file';
  }
  if (
    type.includes('message') ||
    type.includes('comment') ||
    type.includes('annotation') ||
    type.includes('revision') ||
    type.includes('approval')
  ) {
    return 'collaboration';
  }
  return 'project';
}

export async function dispatchNotification(
  client: SupabaseClient,
  params: {
    target: 'creator' | 'client';
    userId?: string | null;
    recipientEmail?: string | null;
    workspaceId?: string | null;
    projectId?: string | null;
    relatedFileId?: string | null;
    type: string;
    category?: NotificationCategory;
    title: string;
    body: string;
    actionUrl?: string | null;
    dedupeKey?: string | null;
    metadata?: Record<string, unknown>;
    email?: {
      template: EmailTemplateKey;
      templateData: Parameters<typeof sendTransactionalEmail>[1]['templateData'];
    } | null;
  }
) {
  const category = params.category ?? inferCategoryFromType(params.type);
  const prefs = params.userId
    ? await getUserNotificationPreferences(client, params.userId)
    : getDefaultNotificationPreferences();

  const isSecurity = category === 'security';
  const allowInApp =
    isSecurity ||
    (prefs.in_app_enabled && (prefs.category_preferences[category]?.in_app ?? true));
  const allowEmail =
    isSecurity ||
    (prefs.email_enabled && (prefs.category_preferences[category]?.email ?? true));

  if (allowInApp && (params.userId || params.recipientEmail)) {
    const isMissingCol = (err: { code?: string; message?: string } | null | undefined) => {
      if (!err) return false;
      const msg = String(err.message || '').toLowerCase();
      const code = String(err.code || '').toUpperCase();
      return (
        code === '42703' ||
        code === 'PGRST204' ||
        msg.includes('does not exist') ||
        msg.includes('schema cache')
      );
    };

    try {
      if (params.target === 'creator' && params.userId) {
        const { error: insertErr } = await client.from('notifications').insert({
          user_id: params.userId,
          workspace_id: params.workspaceId ?? null,
          project_id: params.projectId ?? null,
          type: params.type,
          category,
          title: params.title.slice(0, 140),
          body: params.body.slice(0, 500),
          action_url: params.actionUrl ?? null,
          dedupe_key: params.dedupeKey ?? null,
          metadata: params.metadata ?? {},
        });
        if (insertErr && isMissingCol(insertErr)) {
          await client.from('notifications').insert({
            user_id: params.userId,
            workspace_id: params.workspaceId ?? null,
            project_id: params.projectId ?? null,
            type: params.type,
            title: params.title.slice(0, 140),
            body: params.body.slice(0, 500),
            action_url: params.actionUrl ?? null,
          });
        }
      } else if (params.target === 'client') {
        const { error: clientInsertErr } = await client.from('client_notifications').insert({
          user_id: params.userId ?? null,
          recipient_email: params.recipientEmail ? params.recipientEmail.toLowerCase() : null,
          project_id: params.projectId ?? null,
          workspace_id: params.workspaceId ?? null,
          notification_type: params.type,
          category,
          title: params.title.slice(0, 140),
          description: params.body.slice(0, 500),
          related_file_id: params.relatedFileId ?? null,
          action_url: params.actionUrl ?? null,
          dedupe_key: params.dedupeKey ?? null,
          metadata: params.metadata ?? {},
          is_read: false,
        });
        if (clientInsertErr && isMissingCol(clientInsertErr)) {
          await client.from('client_notifications').insert({
            user_id: params.userId ?? null,
            recipient_email: params.recipientEmail ? params.recipientEmail.toLowerCase() : null,
            project_id: params.projectId ?? null,
            workspace_id: params.workspaceId ?? null,
            notification_type: params.type,
            title: params.title.slice(0, 140),
            description: params.body.slice(0, 500),
            is_read: false,
          });
        }
      }
    } catch {
      // Ignore dedupe_key unique conflict cleanly
    }
  }

  if (params.email && params.recipientEmail) {
    await sendTransactionalEmail(client, {
      workspaceId: params.workspaceId,
      userId: params.userId,
      recipientEmail: params.recipientEmail,
      template: params.email.template,
      templateData: params.email.templateData,
      skipDueToPreference: !allowEmail,
    });
  }
}

/**
 * Checks upcoming deadlines (next 48h) for accessible projects and creates
 * deduplicated in-app + email reminders once per day.
 */
export async function syncUpcomingDeadlineReminders(
  client: SupabaseClient,
  params: {
    workspaceId: string;
    studioName: string;
    userId: string;
    userEmail: string;
    assignedProjectIds?: string[] | 'ALL';
    appOrigin?: string;
  }
) {
  try {
    const todayIso = new Date().toISOString().slice(0, 10);
    const inTwoDays = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    let query = client
      .from('projects')
      .select('id, title, deadline, status')
      .eq('workspace_id', params.workspaceId)
      .not('deadline', 'is', null)
      .gte('deadline', todayIso)
      .lte('deadline', inTwoDays)
      .not('status', 'in', '("approved","completed","archived")');

    if (params.assignedProjectIds !== 'ALL') {
      if (!params.assignedProjectIds || params.assignedProjectIds.length === 0) {
        return;
      }
      query = query.in('id', params.assignedProjectIds);
    }

    const { data: dueSoon } = await query.limit(10);
    if (!dueSoon || dueSoon.length === 0) return;

    await Promise.all(
      dueSoon.map((proj) =>
        dispatchNotification(client, {
          target: 'creator',
          userId: params.userId,
          recipientEmail: params.userEmail,
          workspaceId: params.workspaceId,
          projectId: String(proj.id),
          type: 'deadline_reminder',
          category: 'project',
          title: `Deadline approaching: ${proj.title}`,
          body: `"${proj.title}" is scheduled for completion on ${proj.deadline}.`,
          actionUrl: `/workspace?project=${proj.id}`,
          dedupeKey: `deadline_reminder:${proj.id}:${params.userId}:${todayIso}`,
          metadata: { deadline: proj.deadline },
          email: params.userEmail
            ? {
                template: 'deadline_reminder',
                templateData: {
                  studioName: params.studioName,
                  projectTitle: String(proj.title),
                  deadlineDate: String(proj.deadline),
                  actionUrl: params.appOrigin
                    ? `${params.appOrigin}/workspace?project=${proj.id}`
                    : undefined,
                },
              }
            : null,
        })
      )
    );
  } catch {
    // Non-blocking background sync
  }
}
