import { useState } from 'react';
import { Archive, ArrowDown, Download, Loader2 } from 'lucide-react';
import type { PublicWebsitePayload } from '../../types/websiteBuilder';
import { downloadPublicProjectZip } from '../../lib/websiteApi';
import { useClientProofing } from '../../hooks/useClientProofing';
import { ClientDeliverablesLibrary } from '../client/ClientDeliverablesLibrary';
import { getDeliverableEffectiveStatus } from '../client/DeliverablesTemplateDecks';
import { PhotographyTemplate } from './templates/PhotographyTemplate';
import { VideographyTemplate } from './templates/VideographyTemplate';
import { GraphicDesignTemplate } from './templates/GraphicDesignTemplate';
import { BrandIdentityTemplate } from './templates/BrandIdentityTemplate';
import { WebDesignTemplate } from './templates/WebDesignTemplate';

interface ProjectWebsiteRendererProps {
  payload: PublicWebsitePayload;
  isPreview?: boolean;
  onCreovioClick?: () => void;
}

export function ProjectWebsiteRenderer({
  payload,
  isPreview = false,
  onCreovioClick,
}: ProjectWebsiteRendererProps) {
  const [quickZipBusy, setQuickZipBusy] = useState(false);
  const [quickZipError, setQuickZipError] = useState<string | null>(null);

  const proofing = useClientProofing({
    mode: 'slug',
    identifier: payload.slug,
    active: !isPreview && Boolean(payload.slug),
  });

  const renderTemplate = () => {
    switch (payload.template_type) {
      case 'videography':
        return <VideographyTemplate payload={payload} isPreview={isPreview} />;
      case 'graphic_design':
        return <GraphicDesignTemplate payload={payload} isPreview={isPreview} />;
      case 'brand_identity':
        return <BrandIdentityTemplate payload={payload} isPreview={isPreview} />;
      case 'web_design_dev':
        return <WebDesignTemplate payload={payload} isPreview={isPreview} />;
      case 'photography':
      default:
        return <PhotographyTemplate payload={payload} isPreview={isPreview} />;
    }
  };

  const deliverables = payload.deliverables ?? [];
  const unlockedDeliverables = deliverables.filter((d) => getDeliverableEffectiveStatus(d).canDownload);
  const canBulkZip =
    !isPreview &&
    unlockedDeliverables.length > 0 &&
    payload.deliverySummary?.zipDownloadEnabled !== false;

  const handleQuickDownloadAllZip = async () => {
    if (!canBulkZip || quickZipBusy) return;
    setQuickZipError(null);
    setQuickZipBusy(true);
    try {
      const res = await downloadPublicProjectZip(
        payload.slug,
        unlockedDeliverables.map((d) => d.id)
      );
      if (!res.ok) {
        setQuickZipError(res.error || 'Unable to download ZIP archive.');
      }
    } finally {
      setQuickZipBusy(false);
    }
  };

  const scrollToDeliverables = () => {
    const target = document.getElementById('project-deliverables');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen flex flex-col">
      {!isPreview && deliverables.length > 0 && (
        <div
          style={{
            backgroundColor: payload.theme_settings.surfaceColor || payload.theme_settings.backgroundColor,
            color: payload.theme_settings.textColor,
          }}
          className="sticky top-0 z-30 border-b border-current/12 backdrop-blur-md"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Download className="w-4 h-4 shrink-0 text-[#315BDB] dark:text-[#9BB4FF]" />
              <div className="text-[0.8125rem] font-medium leading-[1.35] truncate tabular-nums">
                {unlockedDeliverables.length > 0
                  ? `${unlockedDeliverables.length} of ${deliverables.length} deliverable${deliverables.length === 1 ? '' : 's'} unlocked for download`
                  : `${deliverables.length} project deliverable${deliverables.length === 1 ? '' : 's'} attached`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canBulkZip && (
                <button
                  type="button"
                  disabled={quickZipBusy}
                  onClick={() => void handleQuickDownloadAllZip()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#315BDB] hover:bg-[#274BB8] px-3.5 py-2 text-[0.8125rem] font-semibold leading-[1.2] text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315BDB] disabled:opacity-60 whitespace-nowrap"
                >
                  {quickZipBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {quickZipBusy
                      ? 'Preparing ZIP...'
                      : `Download All ZIP (${unlockedDeliverables.length})`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={scrollToDeliverables}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-current/20 px-3.5 py-2 text-[0.8125rem] font-semibold leading-[1.2] hover:border-current/45 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#315BDB] whitespace-nowrap"
              >
                <span>View Deliverables</span>
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {quickZipError && (
            <div className="mx-auto max-w-6xl px-4 sm:px-8 pb-2.5 text-[0.75rem] font-medium text-[#9A4229] dark:text-[#FAD2C5]">
              {quickZipError}
            </div>
          )}
        </div>
      )}

      <div className="flex-1">{renderTemplate()}</div>

      {!isPreview && deliverables.length > 0 && (
        <section
          id="project-deliverables"
          aria-label="Project Deliverables & Downloads"
          style={{
            backgroundColor: payload.theme_settings.backgroundColor,
            color: payload.theme_settings.textColor,
          }}
          className="border-t border-current/12 py-14 px-5 sm:px-8 scroll-mt-16"
        >
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-current/15">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-[0.75rem] font-medium uppercase tracking-[0.04em] text-[#315BDB] dark:text-[#9BB4FF]">
                  <Download className="w-3.5 h-3.5" />
                  <span>Client Deliverables &amp; Originals</span>
                </div>
                <h2 className="text-[1.375rem] font-semibold leading-[1.25]">
                  Download Project Files ({deliverables.length})
                </h2>
              </div>
            </div>

            <ClientDeliverablesLibrary
              deliverables={deliverables}
              deliverySummary={payload.deliverySummary}
              proofing={proofing}
              onDownloadOriginal={async (file) => {
                try {
                  const res = await fetch(
                    `/api/public/projects/${encodeURIComponent(payload.slug)}/files/${encodeURIComponent(file.id)}/download`
                  );
                  const json = (await res.json().catch(() => ({}))) as {
                    url?: string;
                    originalFilename?: string;
                    error?: string;
                  };
                  if (!res.ok || !json.url) {
                    return {
                      error: json.error || 'Unable to authorize original file download.',
                    };
                  }
                  return {
                    url: json.url,
                    originalFilename: json.originalFilename || file.original_filename,
                  };
                } catch {
                  return { error: 'Network error while requesting file download.' };
                }
              }}
              onDownloadZip={(fileIds) => downloadPublicProjectZip(payload.slug, fileIds)}
            />
          </div>
        </section>
      )}

      <footer
        style={{
          backgroundColor: payload.theme_settings.backgroundColor,
          color: payload.theme_settings.textColor,
        }}
        className="border-t border-current/10 py-6 px-6 text-center text-[0.75rem] font-medium leading-[1.35] opacity-65 tabular-nums"
      >
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            &copy; {new Date().getFullYear()} {payload.brand_profile?.studioName || payload.studio.name}
          </span>
          {onCreovioClick ? (
            <button
              type="button"
              onClick={onCreovioClick}
              className="hover:opacity-100 underline underline-offset-4 text-[0.875rem] font-semibold leading-[1.2]"
            >
              Presented on CREOVIO
            </button>
          ) : (
            <span>Presented on CREOVIO</span>
          )}
        </div>
      </footer>
    </div>
  );
}

