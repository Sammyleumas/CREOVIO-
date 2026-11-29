import type { PublicWebsitePayload } from '../../types/websiteBuilder';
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

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1">{renderTemplate()}</div>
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
