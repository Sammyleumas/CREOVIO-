import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FolderKanban,
  HardDrive,
  Lock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import type { ProjectRecord } from '../../types/database';
import type {
  AnalyticsOverviewPayload,
  AnalyticsRangePreset,
  ClientAnalyticsDetailPayload,
  ClientAnalyticsListPayload,
  FileAnalyticsPayload,
  ProjectAnalyticsPayload,
} from '../../types/phase8';
import {
  fetchAnalyticsOverview,
  fetchClientAnalytics,
  fetchClientAnalyticsDetail,
  fetchFileAnalytics,
  fetchProjectAnalytics,
} from '../../lib/phase8Api';
import {
  Button,
  Card,
  EmptyState,
  Input,
  LoadingSkeleton,
  NotificationBanner,
  Select,
  StatusIndicator,
  getStatusIcon,
} from '../ui';
import {
  formatBytes,
  formatDateShort,
  formatRelativeTime,
  getCategoryShortLabel,
  getStatusLabel,
  getStatusTone,
} from './helpers';

interface AnalyticsDashboardViewProps {
  accessToken: string;
  projects: ProjectRecord[];
  initialProjectId?: string | null;
  onOpenProject: (project: ProjectRecord) => void;
}

type AnalyticsTab = 'overview' | 'projects' | 'clients' | 'files';

const RANGE_OPTIONS: Array<{ value: AnalyticsRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '6m', label: '6M' },
  { value: '12m', label: '12M' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

function formatDeltaBadge(percent: number | null): string | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  const sign = percent > 0 ? '+' : '';
  return `${sign}${percent}% vs previous period`;
}

export function AnalyticsDashboardView({
  accessToken,
  projects,
  initialProjectId,
  onOpenProject,
}: AnalyticsDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>(
    initialProjectId ? 'projects' : 'overview'
  );
  const [range, setRange] = useState<AnalyticsRangePreset>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || projects[0]?.id || ''
  );

  const [overview, setOverview] = useState<AnalyticsOverviewPayload | null>(null);
  const [projectAnalytics, setProjectAnalytics] = useState<ProjectAnalyticsPayload | null>(null);
  const [clientAnalytics, setClientAnalytics] = useState<ClientAnalyticsListPayload | null>(null);
  const [fileAnalytics, setFileAnalytics] = useState<FileAnalyticsPayload | null>(null);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedClientDetail, setSelectedClientDetail] =
    useState<ClientAnalyticsDetailPayload | null>(null);
  const [loadingClientDetail, setLoadingClientDetail] = useState(false);

  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
      setActiveTab('projects');
    } else if (!selectedProjectId && projects[0]?.id) {
      setSelectedProjectId(projects[0].id);
    }
  }, [initialProjectId, projects, selectedProjectId]);

  const loadCurrentTab = useCallback(async () => {
    if (!accessToken) return;
    if (range === 'custom' && (!customFrom || !customTo)) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      if (activeTab === 'overview') {
        const res = await fetchAnalyticsOverview(accessToken, range, customFrom, customTo);
        if (res.error || !res.data) {
          setErrorMsg(res.error || 'Could not load workspace analytics.');
        } else {
          setOverview(res.data);
        }
      } else if (activeTab === 'projects') {
        if (!selectedProjectId) {
          setProjectAnalytics(null);
        } else {
          const res = await fetchProjectAnalytics(
            accessToken,
            selectedProjectId,
            range,
            customFrom,
            customTo
          );
          if (res.error || !res.data) {
            setErrorMsg(res.error || 'Could not load project analytics.');
          } else {
            setProjectAnalytics(res.data);
          }
        }
      } else if (activeTab === 'clients') {
        const res = await fetchClientAnalytics(accessToken, range, customFrom, customTo);
        if (res.error || !res.data) {
          setErrorMsg(res.error || 'Could not load client engagement analytics.');
        } else {
          setClientAnalytics(res.data);
        }
      } else if (activeTab === 'files') {
        const res = await fetchFileAnalytics(accessToken, range, customFrom, customTo);
        if (res.error || !res.data) {
          setErrorMsg(res.error || 'Could not load file delivery analytics.');
        } else {
          setFileAnalytics(res.data);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeTab, customFrom, customTo, range, selectedProjectId]);

  useEffect(() => {
    void loadCurrentTab();
  }, [loadCurrentTab]);

  const handleInspectClient = async (clientId: string) => {
    setLoadingClientDetail(true);
    try {
      const res = await fetchClientAnalyticsDetail(accessToken, clientId);
      if (res.data) {
        setSelectedClientDetail(res.data);
      } else {
        setErrorMsg(res.error || 'Could not inspect client activity.');
      }
    } finally {
      setLoadingClientDetail(false);
    }
  };

  const maxOverviewBucket = useMemo(() => {
    if (!overview?.timeSeries.length) return 1;
    return Math.max(
      1,
      ...overview.timeSeries.map(
        (b) => b.websiteViews + b.filePreviewViews + b.originalDownloads + b.messages
      )
    );
  }, [overview]);

  const maxProjectBucket = useMemo(() => {
    if (!projectAnalytics?.timeSeries.length) return 1;
    return Math.max(
      1,
      ...projectAnalytics.timeSeries.map(
        (b) => b.views + b.previewViews + b.downloads + b.collaboration
      )
    );
  }, [projectAnalytics]);

  const selectedProjectRecord = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs + Date Filter */}
      <div className="rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(36,38,43,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-[1.3125rem] font-semibold leading-[1.3]">
              Studio Analytics &amp; Insights
            </h2>
            <p className="text-[0.8125rem] font-normal leading-[1.5] text-[#5B5F68] dark:text-[#9397A1] mt-0.5">
              Real telemetry across project websites, client portals, file previews, and zero-loss downloads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-[10px] border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C]">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRange(opt.value)}
                  className={`px-2.5 py-1 rounded-[7px] text-[0.75rem] font-semibold leading-[1.2] studio-transition whitespace-nowrap ${
                    range === opt.value
                      ? 'bg-[#315BDB] text-white'
                      : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:text-[#24262B] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadCurrentTab()}
              disabled={loading}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </Button>
          </div>
        </div>

        {range === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E7E5DF] dark:border-white/10">
            <div>
              <label
                htmlFor="analytics-from"
                className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1"
              >
                From Date
              </label>
              <Input
                id="analytics-from"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="analytics-to"
                className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1"
              >
                To Date
              </label>
              <Input
                id="analytics-to"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button
                size="sm"
                onClick={() => void loadCurrentTab()}
                disabled={!customFrom || !customTo || loading}
              >
                Apply Date Window
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E7E5DF] dark:border-white/10 pt-4">
          {[
            { id: 'overview', label: 'Overview', icon: BarChart3 },
            { id: 'projects', label: 'Project Performance', icon: FolderKanban },
            { id: 'clients', label: 'Client Engagement', icon: Users },
            { id: 'files', label: 'File Delivery', icon: FileCheck2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as AnalyticsTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-[0.875rem] leading-[1.25] studio-transition whitespace-nowrap ${
                  active
                    ? 'bg-[#24262B] dark:bg-[#315BDB] text-white font-semibold'
                    : 'text-[#5B5F68] dark:text-[#C5C8CE] hover:bg-[#F6F3ED] dark:hover:bg-white/5 font-medium'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <NotificationBanner
          tone="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-6">
              {overview.scope === 'assigned_projects' && (
                <NotificationBanner
                  tone="info"
                  message="Showing analytics scoped to projects assigned to your account."
                />
              )}

              {/* Primary KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                  <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                    <span>Website &amp; Portal Views</span>
                    <Eye className="w-4 h-4 text-[#315BDB]" />
                  </div>
                  <div className="text-[1.75rem] font-semibold leading-[1.15] tabular-nums mt-2">
                    {overview.engagementMetrics.websiteViews}
                  </div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                    {overview.engagementMetrics.estimatedUniqueVisitors} unique visitors
                    {overview.comparison.available &&
                    overview.comparison.deltas?.websiteViewsPercent !== null &&
                    overview.comparison.deltas?.websiteViewsPercent !== undefined
                      ? ` · ${formatDeltaBadge(overview.comparison.deltas.websiteViewsPercent)}`
                      : ''}
                  </div>
                </Card>

                <Card>
                  <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                    <span>Authorized Original Downloads</span>
                    <Download className="w-4 h-4 text-[#657F70]" />
                  </div>
                  <div className="text-[1.75rem] font-semibold leading-[1.15] tabular-nums mt-2">
                    {overview.engagementMetrics.originalDownloadsAllowed}
                  </div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                    {overview.engagementMetrics.filePreviewViews} file previews ·{' '}
                    {overview.engagementMetrics.downloadAttemptsDenied} denied
                  </div>
                </Card>

                <Card>
                  <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                    <span>Client Approvals &amp; Revisions</span>
                    <CheckCircle2 className="w-4 h-4 text-[#315BDB]" />
                  </div>
                  <div className="text-[1.75rem] font-semibold leading-[1.15] tabular-nums mt-2">
                    {overview.productivityMetrics.approvalsCompleted} /{' '}
                    {overview.productivityMetrics.approvalsRequested}
                  </div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                    {overview.productivityMetrics.revisionsResolved} of{' '}
                    {overview.productivityMetrics.revisionsRequested} revisions resolved
                  </div>
                </Card>

                <Card>
                  <div className="flex items-center justify-between text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1]">
                    <span>Messages &amp; Feedback</span>
                    <MessageSquare className="w-4 h-4 text-[#D77B60]" />
                  </div>
                  <div className="text-[1.75rem] font-semibold leading-[1.15] tabular-nums mt-2">
                    {overview.engagementMetrics.messagesSent}
                  </div>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] mt-1 tabular-nums">
                    {overview.engagementMetrics.commentsAndAnnotations} comments &amp; annotations
                  </div>
                </Card>
              </div>

              {/* Project + Turnaround + Storage Strip */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <Card className="lg:col-span-8 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[1rem] font-semibold leading-[1.35]">
                        Engagement Activity Timeline ({overview.dateRange.label})
                      </h3>
                      <p className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                        Website views, preview opens, original downloads, and client messages
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#315BDB]" />
                        Views
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#657F70]" />
                        Downloads
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#D77B60]" />
                        Messages
                      </span>
                    </div>
                  </div>

                  {overview.timeSeries.length === 0 ? (
                    <EmptyState
                      icon={<BarChart3 className="w-5 h-5" />}
                      title="No activity recorded in this window"
                      description="Engagement events appear automatically as clients open project websites, preview files, send messages, or download deliverables."
                    />
                  ) : (
                    <div className="space-y-3">
                      <div className="h-[190px] flex items-end gap-1.5 pt-4 border-b border-[#E7E5DF] dark:border-white/10">
                        {overview.timeSeries.slice(-24).map((bucket) => {
                          const total =
                            bucket.websiteViews +
                            bucket.filePreviewViews +
                            bucket.originalDownloads +
                            bucket.messages;
                          const viewsPct = Math.round(
                            ((bucket.websiteViews + bucket.filePreviewViews) / maxOverviewBucket) * 100
                          );
                          const dlPct = Math.round(
                            (bucket.originalDownloads / maxOverviewBucket) * 100
                          );
                          const msgPct = Math.round((bucket.messages / maxOverviewBucket) * 100);

                          return (
                            <div
                              key={bucket.bucket}
                              className="flex-1 min-w-[10px] h-full flex flex-col justify-end group relative"
                              title={`${bucket.bucket}: ${bucket.websiteViews} views, ${bucket.filePreviewViews} previews, ${bucket.originalDownloads} downloads, ${bucket.messages} messages`}
                            >
                              <div className="w-full flex flex-col justify-end gap-[1px] h-full">
                                {total > 0 && (
                                  <>
                                    {msgPct > 0 && (
                                      <div
                                        className="w-full bg-[#D77B60] rounded-t-[3px]"
                                        style={{ height: `${Math.max(4, msgPct)}%` }}
                                      />
                                    )}
                                    {dlPct > 0 && (
                                      <div
                                        className="w-full bg-[#657F70]"
                                        style={{ height: `${Math.max(4, dlPct)}%` }}
                                      />
                                    )}
                                    {viewsPct > 0 && (
                                      <div
                                        className="w-full bg-[#315BDB] rounded-t-[3px]"
                                        style={{ height: `${Math.max(4, viewsPct)}%` }}
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        <span>{overview.timeSeries.slice(-24)[0]?.bucket}</span>
                        <span>{overview.timeSeries[overview.timeSeries.length - 1]?.bucket}</span>
                      </div>
                    </div>
                  )}
                </Card>

                <Card className="lg:col-span-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      Turnaround &amp; Vault Usage
                    </h3>
                    <HardDrive className="w-4 h-4 text-[#315BDB]" />
                  </div>

                  <div className="space-y-3 text-[0.8125rem]">
                    <div className="flex items-center justify-between py-1.5 border-b border-[#E7E5DF] dark:border-white/10">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Projects Active / Total</span>
                      <span className="font-semibold tabular-nums">
                        {overview.projectMetrics.active} / {overview.projectMetrics.total}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-[#E7E5DF] dark:border-white/10">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">On-Time Completion</span>
                      <span className="font-semibold tabular-nums">
                        {overview.projectMetrics.onTimeRate !== null
                          ? `${overview.projectMetrics.onTimeRate}%`
                          : 'No deadline data'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-[#E7E5DF] dark:border-white/10">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Avg Approval Response</span>
                      <span className="font-semibold tabular-nums">
                        {overview.productivityMetrics.avgApprovalResponseHours !== null
                          ? `${overview.productivityMetrics.avgApprovalResponseHours} hrs`
                          : 'No approvals yet'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-[#E7E5DF] dark:border-white/10">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Avg Revision Turnaround</span>
                      <span className="font-semibold tabular-nums">
                        {overview.productivityMetrics.avgRevisionTurnaroundHours !== null
                          ? `${overview.productivityMetrics.avgRevisionTurnaroundHours} hrs`
                          : 'No resolved revisions'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[#5B5F68] dark:text-[#9397A1]">Authenticated Clients</span>
                      <span className="font-semibold tabular-nums">
                        {overview.clientMetrics.authenticatedClients} / {overview.clientMetrics.totalClients}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E7E5DF] dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-[0.75rem] font-medium tabular-nums">
                      <span>Zero-Loss Vault ({overview.storageMetrics.fileCount} files)</span>
                      <span>
                        {formatBytes(overview.storageMetrics.totalBytes)} /{' '}
                        {formatBytes(overview.storageMetrics.quotaBytes)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#315BDB]"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (overview.storageMetrics.totalBytes /
                                Math.max(1, overview.storageMetrics.quotaBytes)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </Card>
              </div>

              {/* Top Projects + Status Distribution + Recent Activity */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <Card className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      Top Engaging Projects
                    </h3>
                    <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                      Click any project to inspect file metrics
                    </span>
                  </div>
                  {overview.topProjects.length === 0 ? (
                    <EmptyState
                      icon={<FolderKanban className="w-5 h-5" />}
                      title="No projects yet"
                      description="Create a project and upload deliverables to begin tracking performance."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[0.8125rem]">
                        <thead>
                          <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                            <th className="py-2 pr-3 font-medium">Project</th>
                            <th className="py-2 px-2 font-medium">Status</th>
                            <th className="py-2 px-2 font-medium text-right">Views</th>
                            <th className="py-2 px-2 font-medium text-right">Downloads</th>
                            <th className="py-2 pl-2 font-medium text-right">Messages</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                          {overview.topProjects.map((proj) => (
                            <tr
                              key={proj.id}
                              onClick={() => {
                                setSelectedProjectId(proj.id);
                                setActiveTab('projects');
                              }}
                              className="cursor-pointer hover:bg-[#F6F3ED]/75 dark:hover:bg-white/5 studio-transition"
                            >
                              <td className="py-2.5 pr-3 font-medium">
                                <div>{proj.title}</div>
                                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                  {getCategoryShortLabel(proj.template_category)} &middot; {proj.filesCount} files
                                </div>
                              </td>
                              <td className="py-2.5 px-2">
                                <StatusIndicator
                                  label={getStatusLabel(proj.status)}
                                  tone={getStatusTone(proj.status)}
                                  icon={getStatusIcon(proj.status)}
                                />
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums">{proj.views}</td>
                              <td className="py-2.5 px-2 text-right tabular-nums">{proj.downloads}</td>
                              <td className="py-2.5 pl-2 text-right tabular-nums">{proj.messages}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>

                <Card className="lg:col-span-5 space-y-4">
                  <h3 className="text-[1rem] font-semibold leading-[1.35]">
                    Status Breakdown &amp; Recent Events
                  </h3>
                  <div className="space-y-2">
                    {overview.projectMetrics.byStatus.map((row) => {
                      const pct = Math.round(
                        (row.count / Math.max(1, overview.projectMetrics.total)) * 100
                      );
                      return (
                        <div key={row.status} className="space-y-1">
                          <div className="flex items-center justify-between text-[0.75rem] tabular-nums">
                            <span>{getStatusLabel(row.status as ProjectRecord['status'])}</span>
                            <span className="font-semibold">{row.count}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#E7E5DF] dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#315BDB]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-[#E7E5DF] dark:border-white/10 space-y-2.5">
                    <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1]">
                      Latest Activity
                    </div>
                    {overview.recentActivity.slice(0, 5).map((item) => (
                      <div key={item.id} className="text-[0.8125rem] space-y-0.5">
                        <div className="font-medium leading-[1.35]">{item.summary}</div>
                        <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                          {item.actor_name}
                          {item.project_title ? ` · ${item.project_title}` : ''} &middot;{' '}
                          {formatRelativeTime(item.created_at)}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {/* PROJECT ANALYTICS TAB */}
          {activeTab === 'projects' && (
            <div className="space-y-6">
              <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 max-w-md">
                  <label
                    htmlFor="analytics-project-select"
                    className="block text-[0.75rem] font-medium text-[#5B5F68] dark:text-[#9397A1] mb-1"
                  >
                    Inspect Project Performance
                  </label>
                  <Select
                    id="analytics-project-select"
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                  >
                    {projects.length === 0 && <option value="">No projects available</option>}
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </Select>
                </div>

                {selectedProjectRecord && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onOpenProject(selectedProjectRecord)}
                    icon={<ExternalLink className="w-3.5 h-3.5" />}
                  >
                    Open Project Workspace
                  </Button>
                )}
              </Card>

              {!projectAnalytics ? (
                <EmptyState
                  icon={<FolderKanban className="w-5 h-5" />}
                  title="Select a project to inspect"
                  description="Choose any project from the selector above to view website visits, file preview telemetry, and download audit records."
                />
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    <Card>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Website Views</div>
                      <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                        {projectAnalytics.metrics.websiteViews}
                      </div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        {projectAnalytics.metrics.estimatedUniqueVisitors} unique
                      </div>
                    </Card>
                    <Card>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Client Portal Visits</div>
                      <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                        {projectAnalytics.metrics.clientVisits}
                      </div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        {projectAnalytics.metrics.lastClientActivityAt
                          ? `Last ${formatRelativeTime(projectAnalytics.metrics.lastClientActivityAt)}`
                          : 'No visits yet'}
                      </div>
                    </Card>
                    <Card>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Preview Opens</div>
                      <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                        {projectAnalytics.metrics.previewViews}
                      </div>
                    </Card>
                    <Card>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Original Downloads</div>
                      <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                        {projectAnalytics.metrics.originalDownloadsAllowed}
                      </div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        {projectAnalytics.metrics.downloadAttemptsDenied} blocked
                      </div>
                    </Card>
                    <Card>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Approvals &amp; Notes</div>
                      <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                        {projectAnalytics.metrics.approvalsCompleted} /{' '}
                        {projectAnalytics.metrics.approvalsRequested}
                      </div>
                      <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                        {projectAnalytics.metrics.messagesCount} msgs ·{' '}
                        {projectAnalytics.metrics.revisionsRequested} rev
                      </div>
                    </Card>
                  </div>

                  {projectAnalytics.timeSeries.length > 0 && (
                    <Card className="space-y-3">
                      <h3 className="text-[1rem] font-semibold leading-[1.35]">
                        Project Timeline ({projectAnalytics.project.durationDays} days active)
                      </h3>
                      <div className="h-[150px] flex items-end gap-1.5 pt-3 border-b border-[#E7E5DF] dark:border-white/10">
                        {projectAnalytics.timeSeries.slice(-24).map((b) => {
                          const vPct = Math.round(((b.views + b.previewViews) / maxProjectBucket) * 100);
                          const dPct = Math.round((b.downloads / maxProjectBucket) * 100);
                          return (
                            <div
                              key={b.bucket}
                              className="flex-1 min-w-[10px] h-full flex flex-col justify-end gap-[1px]"
                              title={`${b.bucket}: ${b.views} views, ${b.previewViews} previews, ${b.downloads} downloads`}
                            >
                              {dPct > 0 && (
                                <div
                                  className="w-full bg-[#657F70] rounded-t-[3px]"
                                  style={{ height: `${Math.max(4, dPct)}%` }}
                                />
                              )}
                              {vPct > 0 && (
                                <div
                                  className="w-full bg-[#315BDB] rounded-t-[3px]"
                                  style={{ height: `${Math.max(4, vPct)}%` }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  )}

                  <Card className="space-y-4">
                    <h3 className="text-[1rem] font-semibold leading-[1.35]">
                      Per-Deliverable File Performance
                    </h3>
                    {projectAnalytics.filePerformance.length === 0 ? (
                      <EmptyState
                        icon={<FileCheck2 className="w-5 h-5" />}
                        title="No stored files yet"
                        description="Upload project deliverables to track preview opens, original downloads, and comments per file."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[0.8125rem]">
                          <thead>
                            <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                              <th className="py-2 pr-3 font-medium">File</th>
                              <th className="py-2 px-2 font-medium text-right">Size</th>
                              <th className="py-2 px-2 font-medium text-right">Previews</th>
                              <th className="py-2 px-2 font-medium text-right">Downloads</th>
                              <th className="py-2 px-2 font-medium text-right">Denied</th>
                              <th className="py-2 px-2 font-medium text-right">Comments</th>
                              <th className="py-2 pl-2 font-medium text-right">Last Activity</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                            {projectAnalytics.filePerformance.map((f) => (
                              <tr key={f.file_id}>
                                <td className="py-2.5 pr-3 font-medium">
                                  <div>{f.filename}</div>
                                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                    v{f.version_number} &middot; {f.file_category}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">
                                  {formatBytes(f.file_size_bytes)}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">{f.previewViews}</td>
                                <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                                  {f.originalDownloadsAllowed}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">
                                  {f.downloadAttemptsDenied}
                                </td>
                                <td className="py-2.5 px-2 text-right tabular-nums">{f.commentsCount}</td>
                                <td className="py-2.5 pl-2 text-right tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                                  {f.lastActivityAt ? formatRelativeTime(f.lastActivityAt) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* CLIENT ENGAGEMENT TAB */}
          {activeTab === 'clients' && clientAnalytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Active Guest Links</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {clientAnalytics.guestAccessSummary.activeGuests}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Guest Link Visits</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {clientAnalytics.guestAccessSummary.guestVisits}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Guest Original Downloads</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {clientAnalytics.guestAccessSummary.guestDownloads}
                  </div>
                </Card>
              </div>

              <Card className="space-y-4">
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  Client Activity &amp; Responsiveness
                </h3>
                {clientAnalytics.clients.length === 0 ? (
                  <EmptyState
                    icon={<Users className="w-5 h-5" />}
                    title="No client engagement records yet"
                    description="Add clients and share projects or deliverables to track portal visits, approvals, and downloads."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[0.8125rem]">
                      <thead>
                        <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                          <th className="py-2 pr-3 font-medium">Client</th>
                          <th className="py-2 px-2 font-medium text-right">Projects</th>
                          <th className="py-2 px-2 font-medium text-right">Visits</th>
                          <th className="py-2 px-2 font-medium text-right">Messages</th>
                          <th className="py-2 px-2 font-medium text-right">Downloads</th>
                          <th className="py-2 px-2 font-medium text-right">Approvals</th>
                          <th className="py-2 px-2 font-medium text-right">Avg Response</th>
                          <th className="py-2 pl-2 font-medium text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                        {clientAnalytics.clients.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium">{c.full_name}</div>
                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                {c.company_name ? `${c.company_name} · ` : ''}
                                {c.email}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{c.projectsCount}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{c.visitsCount}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{c.messagesCount}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                              {c.originalDownloadsAllowed}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {c.approvalsCompleted} done
                              {c.approvalsPending > 0 ? ` (${c.approvalsPending} open)` : ''}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {c.avgResponseHours !== null ? `${c.avgResponseHours}h` : '—'}
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={loadingClientDetail}
                                onClick={() => void handleInspectClient(c.id)}
                              >
                                Inspect
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* FILE DELIVERY ANALYTICS TAB */}
          {activeTab === 'files' && fileAnalytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Stored Deliverables</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {fileAnalytics.summary.totalStoredFiles}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Preview Opens</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {fileAnalytics.summary.previewViews}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Allowed Originals</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1 text-[#657F70] dark:text-[#CBE0D3]">
                    {fileAnalytics.summary.allowedOriginals}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Blocked Attempts</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1 text-[#D77B60]">
                    {fileAnalytics.summary.deniedAttempts}
                  </div>
                </Card>
                <Card>
                  <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">Expired Attempts</div>
                  <div className="text-[1.5rem] font-semibold tabular-nums mt-1">
                    {fileAnalytics.summary.expiredAttempts}
                  </div>
                </Card>
              </div>

              {fileAnalytics.denialReasons.length > 0 && (
                <Card className="space-y-3">
                  <h3 className="text-[1rem] font-semibold leading-[1.35] flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#D77B60]" />
                    <span>Download Policy Enforcement Breakdown</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {fileAnalytics.denialReasons.map((d) => (
                      <div
                        key={d.reason}
                        className="rounded-xl border border-[#E7E5DF] dark:border-white/10 bg-[#F6F3ED] dark:bg-[#16181C] p-3.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-[0.8125rem]">{d.reason}</span>
                        <span className="text-[0.875rem] font-semibold tabular-nums">{d.count}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card className="space-y-4">
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  Top Downloaded &amp; Previewed Deliverables
                </h3>
                {fileAnalytics.topFiles.length === 0 ? (
                  <EmptyState
                    icon={<FileCheck2 className="w-5 h-5" />}
                    title="No file delivery telemetry yet"
                    description="File downloads and preview opens across your projects will appear here."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[0.8125rem]">
                      <thead>
                        <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                          <th className="py-2 pr-3 font-medium">Deliverable</th>
                          <th className="py-2 px-2 font-medium">Project</th>
                          <th className="py-2 px-2 font-medium text-right">Size</th>
                          <th className="py-2 px-2 font-medium text-right">Previews</th>
                          <th className="py-2 px-2 font-medium text-right">Allowed</th>
                          <th className="py-2 px-2 font-medium text-right">Denied</th>
                          <th className="py-2 pl-2 font-medium text-right">Last Downloaded</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                        {fileAnalytics.topFiles.map((f) => (
                          <tr key={f.file_id}>
                            <td className="py-2.5 pr-3 font-medium">
                              <div>{f.filename}</div>
                              <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                                v{f.version_number} &middot; {f.file_category}
                              </div>
                            </td>
                            <td className="py-2.5 px-2">{f.project_title}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {formatBytes(f.file_size_bytes)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{f.previewViews}</td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                              {f.allowedOriginals}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">{f.deniedAttempts}</td>
                            <td className="py-2.5 pl-2 text-right tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                              {f.lastDownloadedAt
                                ? `${formatRelativeTime(f.lastDownloadedAt)}${
                                    f.lastRequesterLabel ? ` · ${f.lastRequesterLabel}` : ''
                                  }`
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card className="space-y-4">
                <h3 className="text-[1rem] font-semibold leading-[1.35]">
                  Recent Zero-Loss Download Audit Records
                </h3>
                {fileAnalytics.recentRecords.length === 0 ? (
                  <p className="text-[0.8125rem] text-[#5B5F68] dark:text-[#9397A1]">
                    No download requests recorded during this period.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[0.8125rem]">
                      <thead>
                        <tr className="border-b border-[#E7E5DF] dark:border-white/10 text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                          <th className="py-2 pr-3 font-medium">File</th>
                          <th className="py-2 px-2 font-medium">Project</th>
                          <th className="py-2 px-2 font-medium">Requester</th>
                          <th className="py-2 px-2 font-medium">Status</th>
                          <th className="py-2 px-2 font-medium">Method</th>
                          <th className="py-2 pl-2 font-medium text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E5DF] dark:divide-white/10">
                        {fileAnalytics.recentRecords.map((rec) => (
                          <tr key={rec.id}>
                            <td className="py-2 pr-3 font-medium">{rec.original_filename}</td>
                            <td className="py-2 px-2">{rec.project_title}</td>
                            <td className="py-2 px-2">{rec.requester_label || 'Client / Guest'}</td>
                            <td className="py-2 px-2">
                              <StatusIndicator
                                label={rec.authorization_status === 'allowed' ? 'Allowed' : 'Denied'}
                                tone={rec.authorization_status === 'allowed' ? 'sage' : 'clay'}
                              />
                              {rec.denial_reason && (
                                <div className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                                  {rec.denial_reason}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-2">{rec.download_method}</td>
                            <td className="py-2 pl-2 text-right tabular-nums text-[#5B5F68] dark:text-[#9397A1]">
                              {formatRelativeTime(rec.created_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* Client Detail Modal */}
      {selectedClientDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#24262B]/60 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#E7E5DF] dark:border-white/10 bg-white dark:bg-[#1E2025] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E5DF] dark:border-white/10">
              <div>
                <h3 className="text-[1.125rem] font-semibold leading-[1.3]">
                  {selectedClientDetail.client.full_name}
                </h3>
                <p className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1]">
                  {selectedClientDetail.client.company_name
                    ? `${selectedClientDetail.client.company_name} · `
                    : ''}
                  {selectedClientDetail.client.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientDetail(null)}
                aria-label="Close client inspection"
                className="p-2 rounded-lg hover:bg-[#F6F3ED] dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-[0.8125rem]">
              <div>
                <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1] mb-2">
                  Assigned Projects ({selectedClientDetail.projects.length})
                </div>
                <div className="space-y-2">
                  {selectedClientDetail.projects.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-[#E7E5DF] dark:border-white/10 p-3 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium">{p.title}</span>
                      <div className="flex items-center gap-2">
                        <StatusIndicator
                          label={getStatusLabel(p.status)}
                          tone={getStatusTone(p.status)}
                        />
                        <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums">
                          <Calendar className="w-3 h-3 inline mr-1" />
                          {formatDateShort(p.deadline)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1] mb-2">
                    Recent Downloads ({selectedClientDetail.downloads.length})
                  </div>
                  {selectedClientDetail.downloads.length === 0 ? (
                    <p className="text-[#5B5F68] dark:text-[#9397A1]">No downloads yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedClientDetail.downloads.slice(0, 6).map((d) => (
                        <div
                          key={d.id}
                          className="rounded-lg border border-[#E7E5DF] dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{d.original_filename}</span>
                          <span className="text-[0.75rem] text-[#5B5F68] dark:text-[#9397A1] tabular-nums shrink-0">
                            {formatRelativeTime(d.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[0.75rem] font-semibold text-[#5B5F68] dark:text-[#9397A1] mb-2">
                    Approvals &amp; Revisions
                  </div>
                  <div className="space-y-1.5">
                    {selectedClientDetail.approvals.slice(0, 4).map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-[#E7E5DF] dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{a.title}</span>
                        <span className="text-[0.75rem] font-semibold">{a.status}</span>
                      </div>
                    ))}
                    {selectedClientDetail.revisions.slice(0, 4).map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg border border-[#E7E5DF] dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          <RotateCcw className="w-3 h-3 inline mr-1" />
                          Round {r.round_number}: {r.description}
                        </span>
                        <span className="text-[0.75rem]">{r.status}</span>
                      </div>
                    ))}
                    {selectedClientDetail.approvals.length === 0 &&
                      selectedClientDetail.revisions.length === 0 && (
                        <p className="text-[#5B5F68] dark:text-[#9397A1]">
                          No approval or revision requests recorded.
                        </p>
                      )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
