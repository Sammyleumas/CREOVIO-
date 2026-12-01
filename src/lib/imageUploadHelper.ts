export const MAX_PROFILE_LOGO_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PREVIEW_IMAGE_FILE_BYTES = MAX_PROFILE_LOGO_FILE_BYTES;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function optimizeRasterImageDataUrl(rawDataUrl: string, maxDimension = 1600): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(rawDataUrl);
          return;
        }
        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const webpDataUrl = canvas.toDataURL('image/webp', 0.88);
        if (webpDataUrl.startsWith('data:image/webp') && webpDataUrl.length < rawDataUrl.length) {
          resolve(webpDataUrl);
          return;
        }
        resolve(rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function processProfileOrLogoFile(
  file: File,
  options?: { allowSvg?: boolean }
): Promise<{ dataUrl?: string; error?: string }> {
  const allowSvg = options?.allowSvg ?? false;
  if (file.size > MAX_PROFILE_LOGO_FILE_BYTES) {
    return { error: 'Image must be 10 MB or smaller.' };
  }

  const mime = (file.type || '').toLowerCase();
  const isSvg = mime === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
  if (isSvg && !allowSvg) {
    return { error: 'Please select a PNG, JPG, or WebP image under 10 MB.' };
  }

  try {
    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl.startsWith('data:image/')) {
      return { error: 'Unsupported image format.' };
    }

    if (!isSvg && file.size > 700 * 1024) {
      const optimized = await optimizeRasterImageDataUrl(rawDataUrl, 1600);
      return { dataUrl: optimized };
    }

    return { dataUrl: rawDataUrl };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to process image file.' };
  }
}
