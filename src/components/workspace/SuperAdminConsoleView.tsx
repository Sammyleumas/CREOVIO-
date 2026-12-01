import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CreditCard,
  Database,
  FolderKanban,
  HardDrive,
  RefreshCw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { ServiceConfigStatus } from '../../types/database';
import type {
  AdminOverviewPayload,
  AdminWorkspaceRow,
  PlanDefinition,
  PlatformPolicySettings,
} from '../../types/phase9_10';
import {
  adminSavePlatformSetting,
  adminUpdateWorkspace,
  fetchAdminOverview,
} from '../../lib/phase9_10Api';
import { Button, Card, Modal, NotificationBanner, StatusIndicator } from '../ui';
import { formatBytes, formatDateShort, formatRelativeTime } from './helpers';

interface SuperAdminConsoleViewProps {
  accessToken: string;
  configStatus: ServiceConfigStatus;
  onOpenSetupGuide: () => void;
  onWorkspaceMutated: () => Promise<void>;
}

type AdminTab = 'overview' | 'workspaces' | 'revenue' | 'settings' | 'audit';

function formatNgnMinor(amountMinor: number, currency = 'NGN'): string {
  const major = (amountMinor || 0) / 100;
  try {
    return new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency,
      minimumFractionDigits: major % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString('en-US')}`;
  }
}

export function SuperAdminConsoleView({
  accessToken,
  configStatus,
  onOpenSetupGuide,
  onWorkspaceMutated,
}: SuperAdminConsoleViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [wsSearch, setWsSearch] = useState('');
  const [editingWs, setEditingWs] = useState<AdminWorkspaceRow | null>(null);
  const [wsPlanCode, setWsPlanCode] = useState('starter');
  const [wsStorageGb, setWsStorageGb] = useState(5);
  const [wsProjectsLimit, setWsProjectsLimit] = useState(3);
  const [wsSeatsLimit, setWsSeatsLimit] = useState(1);
  const [wsSuspended, setWsSuspended] = useState(false);
  const [wsSuspendReason, setWsSuspendReason] = useState('');
  const [savingWs, setSavingWs] = useState(false);

  // Settings drafts
  const [policiesDraft, setPoliciesDraft] = useState<PlatformPolicySettings>({
    allow_new_registrations: true,
    require_email_verification: true,
    maintenance_notice: '',
    max_upload_file_bytes: 5 * 1024 * 1024 * 1024,
    allow_custom_domains: true,
  });
  const [plansDraft, setPlansDraft] = useState<PlanDefinition[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);

  // Live schema verification
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyReport, setVerifyReport] = useState<{
    ok?: boolean;
    message?: string;
    checkedAt?: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAdminOverview(accessToken);
    setLoading(false);
    if (res.error || !res.data) {
      setErrorMsg(res.error || 'Could not load Super Admin platform overview.');
      return;
    }
    setData(res.data);
    setPoliciesDraft(res.data.platformPolicies);
    setPlansDraft(res.data.planCatalog);
  }, [accessToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleRunLiveVerify = async () => {
    setVerifyLoading(true);
    try {
      const res = await fetch('/api/config/verify-supabase');
      const json = (await res.json().catch(() => ({}))) as {
        connected?: boolean;
        databaseSchemaReady?: boolean;
        missingTables?: string[];
        error?: string;
      };
      const missing = json.missingTables ?? [];
      setVerifyReport({
        ok: res.ok && Boolean(json.connected) && missing.length === 0,
        message:
          missing.length > 0
            ? `Missing tables: ${missing.join(', ')}`
            : json.error || 'All Supabase tables, auth, and storage checks passed.',
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setVerifyReport({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach verification endpoint.',
        checkedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      setVerifyLoading(false);
    }
  };

  const openWorkspaceEditor = (ws: AdminWorkspaceRow) => {
    setEditingWs(ws);
    setWsPlanCode(ws.plan_code);
    setWsStorageGb(Math.max(1, Math.round(ws.storage_limit_bytes / 1024 ** 3)));
    setWsProjectsLimit(ws.active_projects_limit);
    setWsSeatsLimit(ws.team_members_limit);
    setWsSuspended(ws.is_suspended);
    setWsSuspendReason(ws.suspended_reason || '');
  };

  const handleSaveWorkspaceOverride = async () => {
    if (!editingWs) return;
    setSavingWs(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await adminUpdateWorkspace(accessToken, editingWs.id, {
        planCode: wsPlanCode !== editingWs.plan_code ? wsPlanCode : undefined,
        storageLimitBytes: Math.max(1, wsStorageGb) * 1024 ** 3,
        activeProjectsLimit: wsProjectsLimit,
        teamMembersLimit: Math.max(1, wsSeatsLimit),
        isSuspended: wsSuspended,
        suspendedReason: wsSuspended ? wsSuspendReason : undefined,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg(`Updated studio limits & status for "${editingWs.studio_name}".`);
      setEditingWs(null);
      await Promise.all([loadOverview(), onWorkspaceMutated()]);
    } finally {
      setSavingWs(false);
    }
  };

  const handleSavePolicies = async () => {
    setSavingSettings(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await adminSavePlatformSetting(accessToken, {
        key: 'platform_policies',
        value: policiesDraft,
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Platform governance policies saved.');
      await loadOverview();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSavePlans = async () => {
    setSavingSettings(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await adminSavePlatformSetting(accessToken, {
        key: 'plan_catalog',
        value: { currency: 'NGN', plans: plansDraft },
      });
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setInfoMsg('Global plan catalog & pricing updated.');
      await loadOverview();
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredWorkspaces = useMemo(() => {
    const rows = data?.workspaces ?? [];
    const q = wsSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (w) =>
        w.studio_name.toLowerCase().includes(q) ||
        w.slug.toLowerCase().includes(q) ||
        w.owner_email.toLowerCase().includes(q) ||
        w.plan_name.toLowerCase().includes(q)
    );
  }, [data?.workspaces, wsSearch]);

  if (loading && !data) {
    return (
      <Card padding="lg" tone="white" className="text-center text-[#5B5F68] dark:text-[#9397A1]">
        Loading Super Admin platform telemetry, workspaces, and audit logs...
      </Card>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[1.875rem] font-semibold leading-[1.2] tracking-[-0.01em] text-[#24262B] dark:text-[#F6F3ED]">
            Super Admin Platform Console
          </h1>
          <p className="text-[0.9375rem] font-normal leading-[1.6] text-[#5B5F68] dark:text-[#C5C8CE] mt-1">
            Monitor workspaces, override plan quotas, verify revenue ledgers, and govern platform policies.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadOverview()} icon={<RefreshCw className="w-3.5 h-3.5" />}>
          Refresh Console
        </Button>
      </div>

      {/* Console Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E7E5DF] dark:border-white/10">
        {[
          { id: 'overview', label: 'Platform Overview', icon: Activity },
          { id: 'workspaces', label: `Workspaces (${data?.workspaces.length ?? 0})`, icon: Building2 },
          { id: 'revenue', label: 'Revenue & Ledger', icon: CreditCard },
          { id: 'settings', label: 'Plans & Policies', icon: Settings2 },
          { id: 'audit', label: 'Audit Logs', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as AdminTab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[0.875rem] border-b-2 studio-transition whitespace-nowrap tabular-nums ${
                active
                  ? 'border-[#315BDB] text-[#315BDB] dark:text-[#7D9CF4] font-semibold'
                  : 'border-transparent text-[#5B5F68] dark:text-[#9397A1] hover:text-[#24262B] dark:hover:text-white font-medium'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <NotificationBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {infoMsg && (
        <NotificationBanner tone="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#315BDB]" />
                <span>Total Studio Workspaces</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {data.metrics.totalWorkspaces}
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#315BDB]" />
                <span>Registered Platform Accounts</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {data.metrics.totalUsers}
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <FolderKanban className="w-3.5 h-3.5 text-[#315BDB]" />
                <span>Total Projects Hosted</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {data.metrics.totalProjects}
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#315BDB]" />
                <span>Aggregate Vault Storage</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {formatBytes(data.metrics.totalStorageBytes)}
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#657F70]" />
                <span>Verified Paystack Volume</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {formatNgnMinor(data.metrics.verifiedRevenueMinor)}
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#657F70]" />
                <span>Active Paid Subscriptions</span>
              </div>
              <div className="text-[1.75rem] font-semibold mt-1 tabular-nums">
                {data.metrics.paidSubscriptionsCount}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                Supabase Service Role
              </div>
              <div className="mt-2">
                <StatusIndicator
                  label={
                    data.serviceHealth.supabaseAdminConfigured && configStatus.supabaseConfigured
                      ? 'Configured'
                      : 'Missing Key'
                  }
                  tone={
                    data.serviceHealth.supabaseAdminConfigured && configStatus.supabaseConfigured
                      ? 'sage'
                      : 'clay'
                  }
                />
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                Private Vault Bucket
              </div>
              <div className="mt-2">
                <StatusIndicator
                  label={data.serviceHealth.storageConfigured ? 'Vault Ready' : 'Pending Bucket'}
                  tone={data.serviceHealth.storageConfigured ? 'sage' : 'clay'}
                />
              </div>
            </Card>
            <Card padding="md" tone="white">
              <div className="text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                Paystack Gateway
              </div>
              <div className="mt-2">
                <StatusIndicator
                  label={data.serviceHealth.paystackConfigured ? 'Secret Key Ready' : 'Not Configured'}
                  tone={data.serviceHealth.paystackConfigured ? 'sage' : 'clay'}
                />
              </div>
            </Card>
          </div>

          <Card padding="lg" tone="white" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-[1.125rem] font-semibold flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#315BDB]" />
                  <span>Live Database &amp; Schema Verification</span>
                </h2>
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1] mt-1">
                  Inspect all Phase 1–10 tables, private storage bucket status, and auth connectivity.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button variant="primary" loading={verifyLoading} onClick={() => void handleRunLiveVerify()}>
                  {verifyLoading ? 'Verifying...' : 'Run Live Verification'}
                </Button>
                <Button variant="outline" onClick={onOpenSetupGuide}>
                  Open SQL Guide
                </Button>
              </div>
            </div>

            {verifyReport && (
              <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 text-[0.875rem] flex items-center justify-between gap-3">
                <span className={verifyReport.ok ? 'text-[#345040] dark:text-[#CBE0D3]' : 'text-[#9A4229] dark:text-[#F5B5A2]'}>
                  {verifyReport.message}
                </span>
                {verifyReport.checkedAt && (
                  <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                    {verifyReport.checkedAt}
                  </span>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: WORKSPACES */}
      {tab === 'workspaces' && (
        <Card padding="lg" tone="white" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[1.125rem] font-semibold">Tenant Workspaces</h2>
              <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                Assign plans, customize storage or project limits, or suspend non-compliant workspaces.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#727680] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={wsSearch}
                onChange={(e) => setWsSearch(e.target.value)}
                placeholder="Search studio, slug, or owner email..."
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] pl-9 pr-3 py-2 text-[0.875rem] focus:border-[#315BDB] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                  <th className="py-2.5 pr-4">Workspace</th>
                  <th className="py-2.5 pr-4">Owner</th>
                  <th className="py-2.5 pr-4">Plan</th>
                  <th className="py-2.5 pr-4">Storage</th>
                  <th className="py-2.5 pr-4">Projects</th>
                  <th className="py-2.5 pr-4">Domain</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5DF]/70 dark:divide-white/5 text-[0.8125rem]">
                {filteredWorkspaces.map((ws) => (
                  <tr key={ws.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                        {ws.studio_name}
                      </div>
                      <div className="text-[0.75rem] font-mono text-[#727680] dark:text-[#9397A1]">
                        /{ws.slug}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div>{ws.owner_name}</div>
                      <div className="text-[0.75rem] text-[#727680] dark:text-[#9397A1]">
                        {ws.owner_email}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-semibold">{ws.plan_name}</td>
                    <td className="py-3 pr-4 tabular-nums">
                      {formatBytes(ws.storage_used_bytes)} / {formatBytes(ws.storage_limit_bytes)}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">
                      {ws.active_projects_count} /{' '}
                      {ws.active_projects_limit < 0 ? 'Unlimited' : ws.active_projects_limit}
                    </td>
                    <td className="py-3 pr-4">
                      {ws.custom_domain ? (
                        <div>
                          <div className="font-mono text-[0.75rem]">{ws.custom_domain}</div>
                          <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                            DNS: {ws.custom_domain_status}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#727680]">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusIndicator
                        label={ws.is_suspended ? 'Suspended' : 'Active'}
                        tone={ws.is_suspended ? 'clay' : 'sage'}
                        icon={ws.is_suspended ? <ShieldAlert className="w-3.5 h-3.5" /> : undefined}
                      />
                    </td>
                    <td className="py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openWorkspaceEditor(ws)}
                        icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
                      >
                        Override
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 3: REVENUE & LEDGER */}
      {tab === 'revenue' && data && (
        <Card padding="lg" tone="white" className="space-y-4">
          <div>
            <h2 className="text-[1.125rem] font-semibold">Platform Payment Ledger</h2>
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
              Recent Paystack subscription and deliverable transactions across all workspaces.
            </p>
          </div>
          {data.transactions.length === 0 ? (
            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-6 text-center text-[0.875rem] text-[#5B5F68]">
              No payment transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                    <th className="py-2.5 pr-4">Timestamp</th>
                    <th className="py-2.5 pr-4">Kind</th>
                    <th className="py-2.5 pr-4">Payer Email</th>
                    <th className="py-2.5 pr-4">Reference</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5DF]/70 dark:divide-white/5 text-[0.8125rem]">
                  {data.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 pr-4 tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                        {formatDateShort(tx.paid_at || tx.created_at)}
                      </td>
                      <td className="py-3 pr-4 font-medium">
                        {tx.transaction_kind === 'subscription' ? 'Workspace Plan' : 'Project Deliverable'}
                      </td>
                      <td className="py-3 pr-4">{tx.payer_email}</td>
                      <td className="py-3 pr-4 font-mono text-[0.75rem]">{tx.paystack_reference}</td>
                      <td className="py-3 pr-4 font-semibold tabular-nums">
                        {formatNgnMinor(tx.amount_minor, tx.currency)}
                      </td>
                      <td className="py-3">
                        <StatusIndicator
                          label={tx.status}
                          tone={tx.status === 'verified' ? 'sage' : tx.status === 'failed' ? 'clay' : 'cobalt'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: PLANS & POLICIES */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <Card padding="lg" tone="white" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[1.125rem] font-semibold">Global Platform Policies</h2>
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                  Stored in <code className="font-mono">platform_settings</code> and enforced across backend routes.
                </p>
              </div>
              <Button loading={savingSettings} onClick={() => void handleSavePolicies()}>
                Save Policies
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policiesDraft.allow_new_registrations}
                  onChange={(e) =>
                    setPoliciesDraft((p) => ({ ...p, allow_new_registrations: e.target.checked }))
                  }
                  className="mt-1 accent-[#315BDB]"
                />
                <div>
                  <div className="text-[0.875rem] font-semibold">Allow New Studio Registrations</div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                    Enable self-serve creator onboarding and workspace initialization.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policiesDraft.allow_custom_domains}
                  onChange={(e) =>
                    setPoliciesDraft((p) => ({ ...p, allow_custom_domains: e.target.checked }))
                  }
                  className="mt-1 accent-[#315BDB]"
                />
                <div>
                  <div className="text-[0.875rem] font-semibold">Enable Custom Presentation Domains</div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                    Allow Agency workspaces to bind and DNS-verify custom hostnames.
                  </div>
                </div>
              </label>

              <div className="space-y-1.5">
                <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
                  Max Single File Upload Size (GB)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={Math.max(1, Math.round(policiesDraft.max_upload_file_bytes / 1024 ** 3))}
                  onChange={(e) =>
                    setPoliciesDraft((p) => ({
                      ...p,
                      max_upload_file_bytes: Math.max(1, Number(e.target.value) || 5) * 1024 ** 3,
                    }))
                  }
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] tabular-nums focus:border-[#315BDB] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
                  Platform Maintenance Banner Notice (Optional)
                </label>
                <input
                  type="text"
                  value={policiesDraft.maintenance_notice}
                  onChange={(e) =>
                    setPoliciesDraft((p) => ({ ...p, maintenance_notice: e.target.value }))
                  }
                  placeholder="Leave blank for normal operation"
                  className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] focus:border-[#315BDB] focus:outline-none"
                />
              </div>
            </div>
          </Card>

          <Card padding="lg" tone="white" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[1.125rem] font-semibold">Global Plan Catalog (NGN)</h2>
                <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                  Adjust pricing and default quota allowances for Starter, Pro, and Agency plans.
                </p>
              </div>
              <Button loading={savingSettings} onClick={() => void handleSavePlans()}>
                Save Plan Catalog
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plansDraft.map((plan, idx) => (
                <div
                  key={plan.code}
                  className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3"
                >
                  <div className="font-semibold text-[1rem]">
                    {plan.name} <span className="text-[0.75rem] font-mono text-[#727680]">({plan.code})</span>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Monthly Price (NGN)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={Math.round(plan.monthly_amount_minor / 100)}
                      onChange={(e) => {
                        const ngn = Math.max(0, Number(e.target.value) || 0);
                        setPlansDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, monthly_amount_minor: ngn * 100 } : item
                          )
                        );
                      }}
                      className="w-full rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Storage Allowance (GB)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={Math.max(1, Math.round(plan.storage_limit_bytes / 1024 ** 3))}
                      onChange={(e) => {
                        const gb = Math.max(1, Number(e.target.value) || 1);
                        setPlansDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, storage_limit_bytes: gb * 1024 ** 3 } : item
                          )
                        );
                      }}
                      className="w-full rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] tabular-nums"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Project Cap (-1=Unl)
                      </label>
                      <input
                        type="number"
                        value={plan.active_projects_limit}
                        onChange={(e) => {
                          const cap = Number(e.target.value);
                          setPlansDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, active_projects_limit: Number.isFinite(cap) ? cap : -1 }
                                : item
                            )
                          );
                        }}
                        className="w-full rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Team Seats
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={plan.team_members_limit}
                        onChange={(e) => {
                          const seats = Math.max(1, Number(e.target.value) || 1);
                          setPlansDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, team_members_limit: seats } : item
                            )
                          );
                        }}
                        className="w-full rounded-[8px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-1.5 text-[0.875rem] tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 5: AUDIT LOGS */}
      {tab === 'audit' && data && (
        <Card padding="lg" tone="white" className="space-y-4">
          <div>
            <h2 className="text-[1.125rem] font-semibold">Platform Audit Logs</h2>
            <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
              Immutable record of Super Admin workspace overrides, suspensions, and policy changes.
            </p>
          </div>
          {data.auditLogs.length === 0 ? (
            <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-6 text-center text-[0.875rem] text-[#5B5F68]">
              No platform audit actions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E7E5DF] dark:divide-white/10 text-[0.8125rem]">
              {data.auditLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#24262B] dark:text-[#F6F3ED]">
                      {log.summary}
                    </div>
                    <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Actor: {log.actor_email} &middot; Action:{' '}
                      <code className="font-mono">{log.action_type}</code>
                    </div>
                  </div>
                  <span className="text-[0.75rem] text-[#727680] dark:text-[#9397A1] tabular-nums shrink-0">
                    {formatRelativeTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Workspace Override Modal */}
      <Modal
        isOpen={Boolean(editingWs)}
        onClose={() => setEditingWs(null)}
        title={editingWs ? `Manage ${editingWs.studio_name}` : 'Manage Workspace'}
        subtitle={editingWs ? `Owner: ${editingWs.owner_email}` : undefined}
        icon={<SlidersHorizontal className="w-4 h-4" />}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingWs(null)}>
              Cancel
            </Button>
            <Button loading={savingWs} onClick={() => void handleSaveWorkspaceOverride()}>
              Save Workspace Overrides
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
              Assigned Plan
            </label>
            <select
              value={wsPlanCode}
              onChange={(e) => {
                const next = e.target.value;
                setWsPlanCode(next);
                const match = data?.planCatalog.find((p) => p.code === next);
                if (match) {
                  setWsStorageGb(Math.max(1, Math.round(match.storage_limit_bytes / 1024 ** 3)));
                  setWsProjectsLimit(match.active_projects_limit);
                  setWsSeatsLimit(match.team_members_limit);
                }
              }}
              className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem]"
            >
              {(data?.planCatalog ?? []).map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
                Storage (GB)
              </label>
              <input
                type="number"
                min={1}
                value={wsStorageGb}
                onChange={(e) => setWsStorageGb(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
                Projects (-1 Unl)
              </label>
              <input
                type="number"
                value={wsProjectsLimit}
                onChange={(e) => setWsProjectsLimit(Number(e.target.value))}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#C5C8CE]">
                Team Seats
              </label>
              <input
                type="number"
                min={1}
                value={wsSeatsLimit}
                onChange={(e) => setWsSeatsLimit(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.875rem] tabular-nums"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={wsSuspended}
                onChange={(e) => setWsSuspended(e.target.checked)}
                className="mt-1 accent-[#D77B60]"
              />
              <div>
                <div className="text-[0.875rem] font-semibold">Suspend Workspace</div>
                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                  Blocks new project creation, file uploads, and team invitations for this tenant.
                </div>
              </div>
            </label>
            {wsSuspended && (
              <input
                type="text"
                value={wsSuspendReason}
                onChange={(e) => setWsSuspendReason(e.target.value)}
                placeholder="Reason for suspension (displayed to workspace owner)"
                className="w-full rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] px-3 py-2 text-[0.875rem]"
              />
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
