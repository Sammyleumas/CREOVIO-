import { createHash, randomUUID } from 'crypto';

export type CreativeFileCategory =
  | 'photography'
  | 'videography'
  | 'graphic_design'
  | 'brand_identity'
  | 'web_design_dev'
  | 'documents_archives';

export interface FileValidationInput {
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  magicBytesHex?: string;
}

export interface ValidatedFileMeta {
  ok: true;
  originalFilename: string;
  extension: string;
  mimeType: string;
  category: CreativeFileCategory;
  isActiveUntrusted: boolean;
  isSafePreviewable: boolean;
}

export interface InvalidFileMeta {
  ok: false;
  error: string;
}

const DANGEROUS_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'msi',
  'sh',
  'bash',
  'zsh',
  'php',
  'phtml',
  'phar',
  'jsp',
  'asp',
  'aspx',
  'vbs',
  'vbe',
  'ps1',
  'psm1',
  'scr',
  'cpl',
  'jar',
  'com',
  'hta',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'appimage',
  'elf',
  'bin',
  'sys',
  'drv',
  'reg',
  'lnk',
  'iso',
]);

interface AllowedFormatSpec {
  category: CreativeFileCategory;
  canonicalMime: string;
  allowedMimes: string[];
  activeUntrusted?: boolean;
  safePreviewable?: boolean;
}

const ALLOWED_FORMATS: Record<string, AllowedFormatSpec> = {
  // Photography
  jpg: {
    category: 'photography',
    canonicalMime: 'image/jpeg',
    allowedMimes: ['image/jpeg', 'image/pjpeg'],
    safePreviewable: true,
  },
  jpeg: {
    category: 'photography',
    canonicalMime: 'image/jpeg',
    allowedMimes: ['image/jpeg', 'image/pjpeg'],
    safePreviewable: true,
  },
  png: {
    category: 'photography',
    canonicalMime: 'image/png',
    allowedMimes: ['image/png'],
    safePreviewable: true,
  },
  webp: {
    category: 'photography',
    canonicalMime: 'image/webp',
    allowedMimes: ['image/webp'],
    safePreviewable: true,
  },
  tif: {
    category: 'photography',
    canonicalMime: 'image/tiff',
    allowedMimes: ['image/tiff', 'image/x-tiff'],
  },
  tiff: {
    category: 'photography',
    canonicalMime: 'image/tiff',
    allowedMimes: ['image/tiff', 'image/x-tiff'],
  },
  dng: {
    category: 'photography',
    canonicalMime: 'image/x-adobe-dng',
    allowedMimes: ['image/x-adobe-dng', 'image/tiff', 'application/octet-stream'],
  },
  cr2: {
    category: 'photography',
    canonicalMime: 'image/x-canon-cr2',
    allowedMimes: ['image/x-canon-cr2', 'application/octet-stream'],
  },
  cr3: {
    category: 'photography',
    canonicalMime: 'image/x-canon-cr3',
    allowedMimes: ['image/x-canon-cr3', 'application/octet-stream'],
  },
  nef: {
    category: 'photography',
    canonicalMime: 'image/x-nikon-nef',
    allowedMimes: ['image/x-nikon-nef', 'application/octet-stream'],
  },
  arw: {
    category: 'photography',
    canonicalMime: 'image/x-sony-arw',
    allowedMimes: ['image/x-sony-arw', 'application/octet-stream'],
  },
  orf: {
    category: 'photography',
    canonicalMime: 'image/x-olympus-orf',
    allowedMimes: ['image/x-olympus-orf', 'application/octet-stream'],
  },
  raf: {
    category: 'photography',
    canonicalMime: 'image/x-fuji-raf',
    allowedMimes: ['image/x-fuji-raf', 'application/octet-stream'],
  },
  heic: {
    category: 'photography',
    canonicalMime: 'image/heic',
    allowedMimes: ['image/heic', 'image/heif', 'application/octet-stream'],
  },
  heif: {
    category: 'photography',
    canonicalMime: 'image/heif',
    allowedMimes: ['image/heif', 'image/heic', 'application/octet-stream'],
  },

  // Videography
  mp4: {
    category: 'videography',
    canonicalMime: 'video/mp4',
    allowedMimes: ['video/mp4', 'application/mp4'],
    safePreviewable: true,
  },
  mov: {
    category: 'videography',
    canonicalMime: 'video/quicktime',
    allowedMimes: ['video/quicktime', 'video/mp4'],
    safePreviewable: true,
  },
  mkv: {
    category: 'videography',
    canonicalMime: 'video/x-matroska',
    allowedMimes: ['video/x-matroska', 'application/octet-stream'],
  },
  webm: {
    category: 'videography',
    canonicalMime: 'video/webm',
    allowedMimes: ['video/webm'],
    safePreviewable: true,
  },
  m4v: {
    category: 'videography',
    canonicalMime: 'video/x-m4v',
    allowedMimes: ['video/x-m4v', 'video/mp4'],
    safePreviewable: true,
  },

  // Graphic Design & Brand Identity
  psd: {
    category: 'graphic_design',
    canonicalMime: 'image/vnd.adobe.photoshop',
    allowedMimes: [
      'image/vnd.adobe.photoshop',
      'application/x-photoshop',
      'application/photoshop',
      'application/octet-stream',
    ],
  },
  ai: {
    category: 'brand_identity',
    canonicalMime: 'application/postscript',
    allowedMimes: ['application/postscript', 'application/pdf', 'application/illustrator', 'application/octet-stream'],
  },
  eps: {
    category: 'brand_identity',
    canonicalMime: 'application/postscript',
    allowedMimes: ['application/postscript', 'application/eps', 'image/x-eps', 'application/octet-stream'],
  },
  svg: {
    category: 'brand_identity',
    canonicalMime: 'image/svg+xml',
    allowedMimes: ['image/svg+xml', 'text/xml', 'application/xml'],
    activeUntrusted: true,
  },

  // Web Design & Development
  html: {
    category: 'web_design_dev',
    canonicalMime: 'text/html',
    allowedMimes: ['text/html', 'text/plain'],
    activeUntrusted: true,
  },
  htm: {
    category: 'web_design_dev',
    canonicalMime: 'text/html',
    allowedMimes: ['text/html', 'text/plain'],
    activeUntrusted: true,
  },
  css: {
    category: 'web_design_dev',
    canonicalMime: 'text/css',
    allowedMimes: ['text/css', 'text/plain'],
    activeUntrusted: true,
  },
  js: {
    category: 'web_design_dev',
    canonicalMime: 'application/javascript',
    allowedMimes: ['application/javascript', 'text/javascript', 'text/plain'],
    activeUntrusted: true,
  },
  mjs: {
    category: 'web_design_dev',
    canonicalMime: 'application/javascript',
    allowedMimes: ['application/javascript', 'text/javascript', 'text/plain'],
    activeUntrusted: true,
  },
  json: {
    category: 'web_design_dev',
    canonicalMime: 'application/json',
    allowedMimes: ['application/json', 'text/plain'],
    activeUntrusted: true,
  },

  // Documents & Archives
  pdf: {
    category: 'documents_archives',
    canonicalMime: 'application/pdf',
    allowedMimes: ['application/pdf'],
    safePreviewable: true,
  },
  docx: {
    category: 'documents_archives',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
      'application/octet-stream',
    ],
  },
  pptx: {
    category: 'documents_archives',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
      'application/octet-stream',
    ],
  },
  xlsx: {
    category: 'documents_archives',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
      'application/octet-stream',
    ],
  },
  zip: {
    category: 'documents_archives',
    canonicalMime: 'application/zip',
    allowedMimes: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    activeUntrusted: true,
  },
};

// Maximum single-file size safety cap (5 GB default, further capped by workspace quota)
export const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024 * 1024;

function sanitizeOriginalFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 180);
  return cleaned || 'deliverable';
}

function hasExecutableSignature(hex: string): boolean {
  if (!hex) return false;
  // Windows PE/MZ ("MZ")
  if (hex.startsWith('4d5a')) return true;
  // Linux ELF
  if (hex.startsWith('7f454c46')) return true;
  // Mach-O / Java class
  if (
    hex.startsWith('cafebabe') ||
    hex.startsWith('feedface') ||
    hex.startsWith('feedfacf') ||
    hex.startsWith('cefaedfe') ||
    hex.startsWith('cffaedfe')
  ) {
    return true;
  }
  return false;
}

function verifyMagicSignature(ext: string, magicHex?: string): string | null {
  if (!magicHex) return null;
  const hex = magicHex.trim().toLowerCase().replace(/[^0-9a-f]/g, '');
  if (hex.length < 8) return null;

  if (hasExecutableSignature(hex)) {
    return 'Executable binary signatures are strictly blocked for security.';
  }

  switch (ext) {
    case 'jpg':
    case 'jpeg':
      if (!hex.startsWith('ffd8ff')) {
        return 'File signature does not match a valid JPEG image.';
      }
      break;
    case 'png':
      if (!hex.startsWith('89504e47')) {
        return 'File signature does not match a valid PNG image.';
      }
      break;
    case 'webp':
      if (!hex.startsWith('52494646') || hex.slice(16, 24) !== '57454250') {
        return 'File signature does not match a valid WebP image.';
      }
      break;
    case 'pdf':
      if (!hex.slice(0, 32).includes('25504446')) {
        return 'File signature does not match a valid PDF document.';
      }
      break;
    case 'psd':
      if (!hex.startsWith('38425053')) {
        return 'File signature does not match a valid Adobe Photoshop (PSD) file.';
      }
      break;
    case 'zip':
    case 'docx':
    case 'pptx':
    case 'xlsx':
      if (!hex.startsWith('504b0304') && !hex.startsWith('504b0506')) {
        return `File signature does not match a valid ${ext.toUpperCase()} archive.`;
      }
      break;
    case 'webm':
    case 'mkv':
      if (!hex.startsWith('1a45dfa3')) {
        return `File signature does not match a valid ${ext.toUpperCase()} media container.`;
      }
      break;
    case 'mp4':
    case 'm4v':
    case 'heic':
    case 'heif':
      if (!hex.slice(8, 24).includes('66747970')) {
        return `File signature does not match a valid ${ext.toUpperCase()} ISO media container.`;
      }
      break;
    case 'tif':
    case 'tiff':
      if (!hex.startsWith('49492a00') && !hex.startsWith('4d4d002a')) {
        return 'File signature does not match a valid TIFF image.';
      }
      break;
    case 'svg': {
      const ascii = Buffer.from(hex.slice(0, 128), 'hex').toString('utf8').toLowerCase();
      if (!ascii.includes('<svg') && !ascii.includes('<?xml')) {
        return 'File header does not appear to be a valid SVG vector file.';
      }
      break;
    }
    default:
      break;
  }

  return null;
}

export function validateUploadCandidate(input: FileValidationInput): ValidatedFileMeta | InvalidFileMeta {
  const originalFilename = sanitizeOriginalFilename(input.filename);
  const dotIdx = originalFilename.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === originalFilename.length - 1) {
    return { ok: false, error: 'File must have a valid extension.' };
  }

  const extension = originalFilename.slice(dotIdx + 1).toLowerCase();
  if (DANGEROUS_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      error: `Executable or script file type (.${extension}) is blocked for security.`,
    };
  }

  const spec = ALLOWED_FORMATS[extension];
  if (!spec) {
    return {
      ok: false,
      error: `Unsupported file format ".${extension}". Allowed formats include photography RAW/TIFF/JPG/PNG, video MP4/MOV/MKV/WebM, design PSD/AI/EPS/SVG/PDF, web handover bundles, and office/ZIP archives.`,
    };
  }

  if (
    !Number.isFinite(input.fileSizeBytes) ||
    input.fileSizeBytes <= 0 ||
    input.fileSizeBytes > MAX_SINGLE_FILE_BYTES
  ) {
    return {
      ok: false,
      error: 'File size must be greater than 0 bytes and under 5 GB.',
    };
  }

  const normalizedMime = (input.mimeType || '').trim().toLowerCase();
  if (
    normalizedMime &&
    normalizedMime !== 'application/octet-stream' &&
    !spec.allowedMimes.includes(normalizedMime)
  ) {
    return {
      ok: false,
      error: `Declared MIME type "${normalizedMime}" does not match ".${extension}" deliverables.`,
    };
  }

  const sigError = verifyMagicSignature(extension, input.magicBytesHex);
  if (sigError) {
    return { ok: false, error: sigError };
  }

  return {
    ok: true,
    originalFilename,
    extension,
    mimeType: spec.canonicalMime,
    category: spec.category,
    isActiveUntrusted: Boolean(spec.activeUntrusted),
    isSafePreviewable: Boolean(spec.safePreviewable),
  };
}

export function buildOriginalStorageKey(params: {
  workspaceId: string;
  projectId: string;
  fileId: string;
  versionNumber: number;
  originalFilename: string;
}): string {
  const safeTail = params.originalFilename
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'original';
  const token = randomUUID().slice(0, 12);
  return `workspaces/${params.workspaceId}/projects/${params.projectId}/originals/${params.fileId}/v${params.versionNumber}/${token}_${safeTail}`;
}

export function buildDerivativeStorageKey(params: {
  workspaceId: string;
  projectId: string;
  originalFileId: string;
  derivativeType: string;
  extension: string;
}): string {
  const token = randomUUID().slice(0, 12);
  return `workspaces/${params.workspaceId}/projects/${params.projectId}/derivatives/${params.originalFileId}/${params.derivativeType}_${token}.${params.extension}`;
}

export function hashIpAddress(ip: string | undefined): string {
  const raw = (ip || 'unknown').trim();
  return createHash('sha256').update(raw).digest('hex').slice(0, 24);
}
