import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Mail,
  RefreshCw,
  Settings2,
  Trash2,
} from 'lucide-react';
import type {
  EmailNotificationLogItem,
  EmailProviderStatus,
  NotificationCategory,
  NotificationPreferences,
  Phase8NotificationItem,
} from '../../types/phase8';
import {
  dismissPhase8Notification,
  fetchEmailLogs,
  fetchNotificationPreferences,
  fetchPhase8Notifications,
  markAllPhase8NotificationsRead,
  markPhase8NotificationRead,
  saveNotificationPreferences,
} from '../../lib/phase8Api';
import {
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  NotificationBanner,
  StatusIndicator,
} from '../ui';
import { formatRelativeTime } from './helpers';

interface NotificationsCenterViewProps {
  accessToken: string;
  canViewEmailLogs: boolean;
  onOpenProjectId?: (projectId: string) => void;
  onUnreadCountChange?: (count: number) => void;
}

type CenterSubTab = 'inbox' | 'preferences' | 'email_logs';

const CATEGORIES: Array<{ id: 'all' | NotificationCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'project', label: 'Project' },
  { id: 'file', label: 'Files' },
  { id: 'collaboration', label: 'Collaboration' },
  { id: 'team', label: 'Team' },
  { id: 'client', label: 'Client' },
  { id: 'security', label: 'Security' },
];

export function NotificationsCenterView({
  accessToken,
  canViewEmailLogs,
  onOpenProjectId,
  onUnreadCountChange,
}: NotificationsCenterViewProps) {
  const [subTab, setSubTab] = useState<CenterSubTab>('inbox');

  const [category, setCategory] = useState<'all' | NotificationCategory>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [notifications, setNotifications] = useState<Phase8NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});

  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [emailProvider, setEmailProvider] = useState<EmailProviderStatus | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLogItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    const res = await fetchPhase8Notifications(accessToken, {
      category,
      unreadOnly,
      limit: 50,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load notifications.');
      return;
    }
    setNotifications(res.data.notifications);
    setUnreadCount(res.data.unreadCount);
    setCategoryCounts(res.data.categoryCounts);
    onUnreadCountChange?.(res.data.unreadCount);
  }, [accessToken, category, onUnreadCountChange, unreadOnly]);

  const loadPreferences = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    const res = await fetchNotificationPreferences(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load notification preferences.');
      return;
    }
    setPreferences(res.data.preferences);
    setEmailProvider(res.data.emailProvider);
  }, [accessToken]);

  const loadLogs = useCallback(async () => {
    if (!accessToken || !canViewEmailLogs) return;
    setLoading(true);
    const res = await fetchEmailLogs(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load email delivery logs.');
      return;
    }
    setEmailLogs(res.data.logs);
    setEmailProvider(res.data.emailProvider);
  }, [accessToken, canViewEmailLogs]);

  useEffect(() => {
    if (subTab === 'inbox') void loadInbox();
    else if (subTab === 'preferences') void loadPreferences();
    else if (subTab === 'email_logs') void loadLogs();
  }, [loadInbox, loadLogs, loadPreferences, subTab]);

  const handleMarkRead = async (id: string) => {
    await markPhase8NotificationRead(accessToken, id);
    await loadInbox();
  };

  const handleMarkAllRead = async () => {
    await markAllPhase8NotificationsRead(accessToken, category);
    await loadInbox();
  };

  const handleDismiss = async (id: string) => {
    await dismissPhase8Notification(accessToken, id);
    await loadInbox();
  };

  const handleToggleCategoryChannel = (
    cat: NotificationCategory,
    channel: 'email' | 'in_app'
  ) => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      category_preferences: {
        ...preferences.category_preferences,
        [cat]: {
          ...preferences.category_preferences[cat],
          [channel]: !preferences.category_preferences[cat][channel],
        },
      },
    });
  };

  const handleSavePrefs = async () => {
    if (!preferences) return;
    setSavingPrefs(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await saveNotificationPreferences(accessToken, preferences);
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'Could not save notification preferences.');
        return;
      }
      setPreferences(res.data.preferences);
      setInfoMsg('Notification preferences updated.');
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div>
          <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
            Notification Center
          </h2>
          <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-0.5 tabular-nums">
            {unreadCount} unread alert{unreadCount === 1 ? '' : 's'} across workspace &amp; projects
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'inbox', label: 'Inbox', icon: Bell },
            { id: 'preferences', label: 'Preferences', icon: Settings2 },
            ...(canViewEmailLogs
              ? [{ id: 'email_logs', label: 'Email Delivery Logs', icon: Mail }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as CenterSubTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-[0.875rem] leading-[1.25] studio-transition whitespace-nowrap ${
                  active
                    ? 'bg-[#24262B] dark:bg-[#315BDB] text-white font-semibold'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-[#F6F3ED] dark:hover:bg-white/5 font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* INBOX TAB */}
          {subTab === 'inbox' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((c) => {
                    const count = categoryCounts[c.id] ?? 0;
                    const active = category === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategory(c.id)}
                        className={`px-3 py-1.5 rounded-[10px] border text-[0.75rem] font-semibold studio-transition tabular-nums ${
                          active
                            ? 'border-[#315BDB] bg-[#315BDB] text-white'
                            : 'border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#5B5F68] dark:text-[#C5C8CE]'
                        }`}
                      >
                        {c.label} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2.5">
                  <label className="inline-flex items-center gap-2 text-[0.8125rem] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      onChange={(e) => setUnreadOnly(e.target.checked)}
                    />
                    <span>Unread only</span>
                  </label>

                  {unreadCount > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleMarkAllRead()}
                      icon={<CheckCheck className="w-3.5 h-3.5" />}
                    >
                      Mark All Read
                    </Button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <EmptyState
                  icon={<Bell className="w-5 h-5" />}
                  title="Inbox is clear"
                  description="You have no active notifications matching this filter."
                />
              ) : (
                <div className="space-y-2.5">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 studio-transition ${
                        n.read_at
                          ? 'border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] opacity-85'
                          : 'border-[#B8CAEE] dark:border-[#315BDB]/45 bg-white dark:bg-[#1E2025] shadow-[0_1px_2px_rgba(36,38,43,0.04)]'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!n.read_at && (
                            <span className="text-[0.75rem] font-semibold text-[#315BDB] dark:text-[#7D9CF4]">
                              Unread
                            </span>
                          )}
                          <span className="font-semibold text-[0.9375rem]">{n.title}</span>
                          <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                            &middot; {n.category} &middot; {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                        <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#C5C8CE]">
                          {n.body}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {n.project_id && onOpenProjectId && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onOpenProjectId(n.project_id!)}
                            icon={<ExternalLink className="w-3.5 h-3.5" />}
                          >
                            Open Project
                          </Button>
                        )}
                        {!n.read_at && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleMarkRead(n.id)}
                            icon={<Check className="w-3.5 h-3.5" />}
                          >
                            Mark Read
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Dismiss notification"
                          onClick={() => void handleDismiss(n.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#5B5F68]" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PREFERENCES TAB */}
          {subTab === 'preferences' && preferences && (
            <Card className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E7E5DF] dark:border-white/10">
                <div>
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    Notification Channels &amp; Preferences
                  </h3>
                  <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                    Choose which workspace events trigger email delivery and in-app inbox alerts.
                  </p>
                </div>
                {emailProvider && (
                  <StatusIndicator
                    label={
                      emailProvider.configured
                        ? `Email Provider: ${emailProvider.provider}`
                        : 'Email Provider Not Configured'
                    }
                    tone={emailProvider.configured ? 'sage' : 'neutral'}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-[0.9375rem]">Transactional Email Alerts</div>
                    <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Master switch for email notifications sent to your inbox
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.email_enabled}
                    onChange={(e) =>
                      setPreferences({ ...preferences, email_enabled: e.target.checked })
                    }
                    className="w-4 h-4"
                  />
                </label>

                <label className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-semibold text-[0.9375rem]">In-App Notification Bell</div>
                    <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Show live alerts inside CREOVIO workspace
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.in_app_enabled}
                    onChange={(e) =>
                      setPreferences({ ...preferences, in_app_enabled: e.target.checked })
                    }
                    className="w-4 h-4"
                  />
                </label>
              </div>

              <div className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                {(
                  [
                    { id: 'project', label: 'Projects & Milestones' },
                    { id: 'file', label: 'Deliverables & Downloads' },
                    { id: 'collaboration', label: 'Messages, Comments & Revisions' },
                    { id: 'team', label: 'Team Invitations & Assignments' },
                    { id: 'client', label: 'Client Access & Approvals' },
                    { id: 'security', label: 'Security & Role Changes' },
                  ] as Array<{ id: NotificationCategory; label: string }>
                ).map((row) => {
                  const pref = preferences.category_preferences[row.id] ?? {
                    email: true,
                    in_app: true,
                  };
                  return (
                    <div
                      key={row.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <span className="font-medium text-[0.9375rem]">{row.label}</span>
                      <div className="flex items-center gap-6 text-[0.8125rem]">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!preferences.in_app_enabled}
                            checked={pref.in_app}
                            onChange={() => handleToggleCategoryChannel(row.id, 'in_app')}
                          />
                          <span>In-App</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!preferences.email_enabled}
                            checked={pref.email}
                            onChange={() => handleToggleCategoryChannel(row.id, 'email')}
                          />
                          <span>Email</span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2">
                <Button disabled={savingPrefs} onClick={() => void handleSavePrefs()}>
                  {savingPrefs ? 'Saving...' : 'Save Preferences'}
                </Button>
              </div>
            </Card>
          )}

          {/* EMAIL DELIVERY LOGS TAB */}
          {subTab === 'email_logs' && canViewEmailLogs && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    Transactional Email Delivery Logs
                  </h3>
                  <p className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                    Audit history of team invites, client updates, and collaboration emails.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadLogs()}
                  icon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Refresh
                </Button>
              </div>

              {emailLogs.length === 0 ? (
                <EmptyState
                  icon={<Mail className="w-5 h-5" />}
                  title="No email delivery attempts logged"
                  description="Transactional email dispatches from your workspace will be audited here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[0.8125rem]">
                    <thead>
                      <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        <th className="py-2 pr-3 font-medium">Recipient</th>
                        <th className="py-2 px-2 font-medium">Subject</th>
                        <th className="py-2 px-2 font-medium">Type</th>
                        <th className="py-2 px-2 font-medium">Status</th>
                        <th className="py-2 pl-2 font-medium text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                      {emailLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 pr-3 font-medium">{log.recipient_email}</td>
                          <td className="py-2.5 px-2">{log.subject}</td>
                          <td className="py-2.5 px-2">{log.notification_type}</td>
                          <td className="py-2.5 px-2">
                            <StatusIndicator
                              label={log.delivery_status.replace(/_/g, ' ')}
                              tone={
                                log.delivery_status === 'sent'
                                  ? 'sage'
                                  : log.delivery_status === 'failed'
                                    ? 'clay'
                                    : 'neutral'
                              }
                            />
                            {log.error_message && (
                              <div className="text-[0.75rem] text-[#9A4229] dark:text-[#FAD2C5] mt-0.5">
                                {log.error_message}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pl-2 text-right tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                            {formatRelativeTime(log.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
