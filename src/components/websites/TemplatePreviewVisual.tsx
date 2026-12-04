import { Camera, Grid, Layers, Palette } from 'lucide-react';
import type { WebsiteTemplateType } from '../../types/websiteBuilder';

interface TemplatePreviewVisualProps {
  template: {
    type: WebsiteTemplateType;
    name: string;
    suitableCategory?: string;
    previewImageUrl?: string;
  };
  showImage?: boolean;
  className?: string;
}

export function TemplatePreviewVisual({
  template,
  showImage = false,
  className = '',
}: TemplatePreviewVisualProps) {
  if (showImage && template.previewImageUrl) {
    return (
      <img
        src={template.previewImageUrl}
        alt={template.name}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  if (template.type === 'photography') {
    return (
      <div
        className={`w-full h-full bg-[#181A1F] text-[#F6F3ED] p-5 flex flex-col justify-between relative overflow-hidden ${className}`}
      >
        <div className="flex items-center justify-between text-[0.6875rem] font-mono uppercase tracking-[0.12em] text-[#9397A1]">
          <span>Editorial Monograph</span>
          <Camera className="w-3.5 h-3.5 text-[#7D9CF4]" />
        </div>
        <div className="grid grid-cols-3 gap-2 my-auto py-2">
          <div className="col-span-2 aspect-[4/3] rounded border border-white/15 bg-white/[0.04] flex items-center justify-center">
            <div className="w-8 h-8 rounded-full border border-dashed border-white/30" />
          </div>
          <div className="space-y-2">
            <div className="h-1/2 rounded border border-white/15 bg-white/[0.03]" />
            <div className="h-1/2 rounded border border-[#315BDB]/45 bg-[#315BDB]/15" />
          </div>
        </div>
        <div className="flex items-center justify-between text-[0.6875rem] font-mono text-[#9397A1]">
          <span>MASONRY · LIGHTBOX</span>
          <span>RAW · TIFF</span>
        </div>
      </div>
    );
  }

  if (template.type === 'graphic_design') {
    return (
      <div
        className={`w-full h-full bg-[#1B1D22] text-[#F6F3ED] p-5 flex flex-col justify-between relative overflow-hidden ${className}`}
      >
        <div className="flex items-center justify-between text-[0.6875rem] font-mono uppercase tracking-[0.12em] text-[#9397A1]">
          <span>Swiss Campaign Grid</span>
          <Grid className="w-3.5 h-3.5 text-[#7D9CF4]" />
        </div>
        <div className="grid grid-cols-12 gap-2 my-auto py-2 items-stretch">
          <div className="col-span-5 rounded border border-white/15 bg-[#315BDB]/20 p-2.5 flex flex-col justify-between min-h-[72px]">
            <span className="text-[0.625rem] font-mono text-[#9BB4FF]">01 / POSTER</span>
            <div className="h-1.5 w-3/4 bg-white/30 rounded-full" />
          </div>
          <div className="col-span-7 rounded border border-white/15 bg-white/[0.04] p-2.5 flex flex-col justify-between min-h-[72px]">
            <span className="text-[0.625rem] font-mono text-[#9397A1]">BEFORE / AFTER DIFF</span>
            <div className="h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
              <div className="h-full w-1/2 bg-[#315BDB]" />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between text-[0.6875rem] font-mono text-[#9397A1]">
          <span>PSD · AI · CMYK PDF</span>
          <span>PINNED NOTES</span>
        </div>
      </div>
    );
  }

  // Brand Identity & default structured wireframe
  return (
    <div
      className={`w-full h-full bg-[#181A1F] text-[#F6F3ED] p-5 flex flex-col justify-between relative overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between text-[0.6875rem] font-mono uppercase tracking-[0.12em] text-[#9397A1]">
        <span>Identity Book System</span>
        {template.type === 'brand_identity' ? (
          <Palette className="w-3.5 h-3.5 text-[#7D9CF4]" />
        ) : (
          <Layers className="w-3.5 h-3.5 text-[#7D9CF4]" />
        )}
      </div>
      <div className="grid grid-cols-4 gap-2 my-auto py-2">
        <div className="col-span-2 rounded border border-dashed border-white/25 bg-white/[0.03] p-3 flex items-center justify-center text-[0.75rem] font-semibold tracking-wider text-white/80">
          1x CLEAR
        </div>
        <div className="rounded bg-[#24262B] border border-white/15 h-16" />
        <div className="rounded bg-[#315BDB] border border-white/15 h-16" />
      </div>
      <div className="flex items-center justify-between text-[0.6875rem] font-mono text-[#9397A1]">
        <span>HEX · RGB · CLEAR SPACE</span>
        <span>VECTOR SUITE</span>
      </div>
    </div>
  );
}
