import { Download } from 'lucide-react';
import type { PublicWebsitePayload } from '../../types/websiteBuilder';
import { ClientDeliverablesLibrary } from '../client/ClientDeliverablesLibrary';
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

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1">{renderTemplate()}</div>

      {!isPreview && deliverables.length > 0 && (
        <section
          aria-label="Project Deliverables & Downloads"
          style={{
            backgroundColor: payload.theme_settings.backgroundColor,
            color: payload.theme_settings.textColor,
          }}
          className="border-t border-current/12 py-14 px-5 sm:px-8"
        >
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="creovio-glass rounded-2xl p-6 sm:p-8 text-[#24262B] dark:text-[#F6F3ED] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E7E5DF]/70 dark:border-white/10">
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
              />
            </div>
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
