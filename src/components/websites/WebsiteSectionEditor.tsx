import { Plus, Trash2 } from 'lucide-react';
import type { BrandColorSwatch, WebsiteSectionRecord } from '../../types/websiteBuilder';

interface WebsiteSectionEditorProps {
  section: WebsiteSectionRecord;
  onChange: (updated: WebsiteSectionRecord) => void;
}

export function WebsiteSectionEditor({ section, onChange }: WebsiteSectionEditorProps) {
  const content = section.section_content || {};

  const setField = (key: string, value: unknown) => {
    onChange({
      ...section,
      section_content: {
        ...content,
        [key]: value,
      },
    });
  };

  const renderTextInput = (key: string, label: string, placeholder = '') => (
    <div className="space-y-1">
      <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
        {label}
      </label>
      <input
        type="text"
        value={typeof content[key] === 'string' ? (content[key] as string) : ''}
        onChange={(e) => setField(key, e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
      />
    </div>
  );

  const renderTextArea = (key: string, label: string, rows = 3) => (
    <div className="space-y-1">
      <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
        {label}
      </label>
      <textarea
        rows={rows}
        value={typeof content[key] === 'string' ? (content[key] as string) : ''}
        onChange={(e) => setField(key, e.target.value)}
        className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
      />
    </div>
  );

  const swatches: BrandColorSwatch[] | null = Array.isArray(content.swatches)
    ? (content.swatches as BrandColorSwatch[])
    : Array.isArray(content.tokens)
      ? (content.tokens as BrandColorSwatch[])
      : null;

  const swatchFieldKey = Array.isArray(content.swatches) ? 'swatches' : 'tokens';

  return (
    <div className="space-y-4 pt-3 border-t border-[#E7E5DF] dark:border-white/10">
      <div className="space-y-1">
        <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
          Section Label (Builder Overview)
        </label>
        <input
          type="text"
          value={section.section_title}
          onChange={(e) => onChange({ ...section, section_title: e.target.value })}
          className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
        />
      </div>

      {/* Hero Sections */}
      {section.section_type.endsWith('_hero') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {renderTextInput('kicker', 'Eyebrow / Kicker')}
          {renderTextInput('headline', 'Hero Headline')}
          <div className="sm:col-span-2">{renderTextArea('lead', 'Hero Lead Copy', 2)}</div>
          {'location' in content && renderTextInput('location', 'Shoot Location')}
          {'shootDate' in content && renderTextInput('shootDate', 'Shoot Date')}
          {'runtime' in content && renderTextInput('runtime', 'Runtime')}
          {'aspectSpec' in content && renderTextInput('aspectSpec', 'Aspect / Color Spec')}
          {'releaseTag' in content && renderTextInput('releaseTag', 'Release Version Tag')}
          {'liveWebsiteUrl' in content &&
            renderTextInput('liveWebsiteUrl', 'Live Website HTTPS URL', 'https://staging.example.com')}
          {'enableOptional3dEmblem' in content && (
            <label className="sm:col-span-2 flex items-center gap-2 text-[0.8125rem] font-medium leading-[1.5] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={Boolean(content.enableOptional3dEmblem)}
                onChange={(e) => setField('enableOptional3dEmblem', e.target.checked)}
                className="rounded border-[#E7E5DF] accent-[#315BDB]"
              />
              <span>Show interactive 3D Brand Emblem in Hero stage</span>
            </label>
          )}
        </div>
      )}

      {/* Standard Text / Heading Sections */}
      {!section.section_type.endsWith('_hero') && (
        <div className="space-y-3">
          {'heading' in content && renderTextInput('heading', 'Section Heading')}
          {'subheading' in content && renderTextInput('subheading', 'Subheading')}
          {'introduction' in content && renderTextArea('introduction', 'Editorial Introduction', 2)}
          {'body' in content && renderTextArea('body', 'Body Copy', 3)}
          {'story' in content && renderTextArea('story', 'Brand Story Narrative', 3)}
          {'description' in content && renderTextArea('description', 'Description', 2)}
          {'summary' in content && renderTextArea('summary', 'Summary Note', 2)}
          {'cameraNotes' in content && renderTextInput('cameraNotes', 'Camera / Technical Notes')}
          {'location' in content && renderTextInput('location', 'Location')}
          {'dateLabel' in content && renderTextInput('dateLabel', 'Date')}
          {'deliverableSummary' in content &&
            renderTextInput('deliverableSummary', 'Deliverable Fidelity Note')}
          {'formatTags' in content && renderTextInput('formatTags', 'Deliverable Format Tags')}

          {/* Videography Credits */}
          {'director' in content && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderTextInput('director', 'Director')}
              {renderTextInput('cinematography', 'Cinematography / Camera')}
              {renderTextInput('colorist', 'Color Grade')}
              {renderTextInput('audioMix', 'Audio Mix')}
            </div>
          )}

          {/* Photography Collections */}
          {Array.isArray(content.collections) && (
            <div className="space-y-1">
              <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                Collection Filter Tabs (comma-separated)
              </label>
              <input
                type="text"
                value={(content.collections as string[]).join(', ')}
                onChange={(e) =>
                  setField(
                    'collections',
                    e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean)
                  )
                }
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
              />
            </div>
          )}

          {/* Before / After Labels */}
          {'beforeLabel' in content && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderTextInput('beforeLabel', 'Before Image Label')}
              {renderTextInput('afterLabel', 'After Image Label')}
            </div>
          )}

          {/* Brand Logo Captions */}
          {'primaryCaption' in content && (
            <div className="grid grid-cols-1 gap-3">
              {renderTextInput('primaryCaption', 'Primary Logo Caption')}
              {renderTextInput('secondaryCaption', 'Secondary Variation Caption')}
              {renderTextInput('markCaption', 'Brand Mark Caption')}
            </div>
          )}

          {/* Brand Construction */}
          {'clearSpaceRule' in content && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                {renderTextInput('clearSpaceRule', 'Clear Space Specification')}
              </div>
              {renderTextInput('minDigitalPx', 'Digital Minimum Size')}
              {renderTextInput('minPrintMm', 'Print Minimum Size')}
            </div>
          )}

          {/* Brand Typography */}
          {'displayFontName' in content && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderTextInput('displayFontName', 'Display Font Name')}
              {renderTextInput('displayFontRole', 'Display Usage Role')}
              {renderTextInput('bodyFontName', 'Body Font Name')}
              {renderTextInput('bodyFontRole', 'Body Usage Role')}
              <div className="sm:col-span-2">
                {renderTextInput('specimenQuote', 'Specimen Pull Quote')}
              </div>
            </div>
          )}

          {/* Brand Applications */}
          {'patternsNote' in content && (
            <div className="space-y-3">
              {renderTextArea('patternsNote', 'Patterns Application Note', 2)}
              {renderTextArea('stationeryNote', 'Stationery Mockups Note', 2)}
              {renderTextArea('merchandiseNote', 'Merchandise Mockups Note', 2)}
            </div>
          )}

          {/* Web Design Live Staging URL */}
          {'liveWebsiteUrl' in content && (
            <div className="grid grid-cols-1 gap-3">
              {renderTextInput('liveWebsiteUrl', 'Live Staging HTTPS URL', 'https://your-site.vercel.app')}
              {renderTextInput('previewCaption', 'Preview Caption')}
            </div>
          )}

          {/* Swatches / Color System Editor */}
          {swatches && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Brand Color Swatches
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setField(swatchFieldKey, [
                      ...swatches,
                      {
                        id: `sw-${Date.now()}`,
                        name: 'New Color',
                        hex: '#315BDB',
                        role: 'accent',
                        usageNote: 'Accent highlight',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4] hover:underline whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Color</span>
                </button>
              </div>
              <div className="space-y-2">
                {swatches.map((sw, idx) => (
                  <div
                    key={sw.id || idx}
                    className="grid grid-cols-12 gap-2 items-center rounded-lg border border-[#E7E5DF] dark:border-white/10 p-2 bg-[#F6F3ED] dark:bg-[#16181C]"
                  >
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(sw.hex) ? sw.hex : '#24262B'}
                      onChange={(e) => {
                        const next = [...swatches];
                        next[idx] = { ...sw, hex: e.target.value };
                        setField(swatchFieldKey, next);
                      }}
                      className="col-span-2 h-8 w-full rounded cursor-pointer border-0 bg-transparent"
                      aria-label={`Color picker for ${sw.name}`}
                    />
                    <input
                      type="text"
                      value={sw.name}
                      onChange={(e) => {
                        const next = [...swatches];
                        next[idx] = { ...sw, name: e.target.value };
                        setField(swatchFieldKey, next);
                      }}
                      placeholder="Name"
                      className="col-span-4 rounded border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] px-2 py-1 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                    <select
                      value={sw.role}
                      onChange={(e) => {
                        const next = [...swatches];
                        next[idx] = {
                          ...sw,
                          role: e.target.value as BrandColorSwatch['role'],
                        };
                        setField(swatchFieldKey, next);
                      }}
                      className="col-span-4 rounded border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] px-2 py-1 text-[0.9375rem] font-normal leading-[1.5]"
                    >
                      <option value="primary">Primary</option>
                      <option value="secondary">Secondary</option>
                      <option value="accent">Accent</option>
                      <option value="neutral">Neutral</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setField(
                          swatchFieldKey,
                          swatches.filter((_, i) => i !== idx)
                        )
                      }
                      className="col-span-2 flex justify-center p-1 text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded"
                      aria-label="Remove color swatch"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* String Array Lists (Items / Stack / Features) */}
          {Array.isArray(content.items) && (
            <div className="space-y-1">
              <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                Deliverables Checklist (one item per line)
              </label>
              <textarea
                rows={4}
                value={(content.items as string[]).join('\n')}
                onChange={(e) =>
                  setField(
                    'items',
                    e.target.value
                      .split('\n')
                      .map((l) => l.trim())
                      .filter(Boolean)
                  )
                }
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
              />
            </div>
          )}

          {Array.isArray(content.stack) && (
            <div className="space-y-1">
              <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                Technology Stack (comma-separated)
              </label>
              <input
                type="text"
                value={(content.stack as string[]).join(', ')}
                onChange={(e) =>
                  setField(
                    'stack',
                    e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean)
                  )
                }
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
              />
            </div>
          )}

          {Array.isArray(content.features) && (
            <div className="space-y-1">
              <label className="block text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                Delivered Features (one per line)
              </label>
              <textarea
                rows={3}
                value={(content.features as string[]).join('\n')}
                onChange={(e) =>
                  setField(
                    'features',
                    e.target.value
                      .split('\n')
                      .map((l) => l.trim())
                      .filter(Boolean)
                  )
                }
                className="w-full rounded-lg border border-[#E7E5DF] dark:border-white/15 bg-[#F6F3ED] dark:bg-[#16181C] px-3 py-2 text-[0.9375rem] font-normal leading-[1.5] text-[#24262B] dark:text-[#F6F3ED] focus:outline-none focus:border-[#315BDB] focus:ring-2 focus:ring-[#315BDB]/20"
              />
            </div>
          )}

          {/* Design Explanations Notes */}
          {Array.isArray(content.notes) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[0.75rem] font-medium leading-[1.35] text-[#5B5F68] dark:text-[#9397A1]">
                  Design Rationale Cards
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setField('notes', [
                      ...(content.notes as Array<{ title: string; detail: string }>),
                      { title: 'New Rationale', detail: 'Describe creative and functional decision.' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-[0.875rem] font-semibold leading-[1.2] text-[#315BDB] dark:text-[#7D9CF4]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Note</span>
                </button>
              </div>
              {(content.notes as Array<{ title: string; detail: string }>).map((note, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#E7E5DF] dark:border-white/10 p-3 space-y-2 bg-[#F6F3ED] dark:bg-[#16181C]"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={note.title}
                      onChange={(e) => {
                        const next = [...(content.notes as Array<{ title: string; detail: string }>)];
                        next[idx] = { ...note, title: e.target.value };
                        setField('notes', next);
                      }}
                      className="flex-1 rounded border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] px-2.5 py-1.5 text-[0.9375rem] font-normal leading-[1.5]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setField(
                          'notes',
                          (content.notes as Array<{ title: string; detail: string }>).filter(
                            (_, i) => i !== idx
                          )
                        )
                      }
                      className="p-1 text-red-600 dark:text-red-400"
                      aria-label="Delete design note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={note.detail}
                    onChange={(e) => {
                      const next = [...(content.notes as Array<{ title: string; detail: string }>)];
                      next[idx] = { ...note, detail: e.target.value };
                      setField('notes', next);
                    }}
                    className="w-full rounded border border-[#E7E5DF] dark:border-white/15 bg-white dark:bg-[#1E2025] text-[#24262B] dark:text-[#F6F3ED] px-2.5 py-1.5 text-[0.9375rem] font-normal leading-[1.5]"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
