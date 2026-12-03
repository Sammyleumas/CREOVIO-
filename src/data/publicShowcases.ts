import type { DownloadPolicyMode, ProjectStatus, TemplateCategory } from '../types/database';

export interface PublicDeliverableFile {
  id: string;
  original_filename: string;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  current_version: number;
  collection_name: string;
  caption: string;
  preview_url: string;
  download_enabled: boolean;
}

export interface PublicFeedbackNote {
  id: string;
  file_id: string | null;
  author_name: string;
  body: string;
  video_timestamp_seconds: number | null;
  status: 'open' | 'resolved';
  created_at: string;
  annotation?: {
    x_percent: number;
    y_percent: number;
    marker_number: number;
  };
}

export interface PublicProjectPayload {
  slug: string;
  isDemoShowcase: boolean;
  requiresPasscode?: boolean;
  studio: {
    name: string;
    professionLabel: string;
    contactEmail: string;
    primaryColor: string;
    accentColor: string;
  };
  project: {
    id: string;
    title: string;
    description: string;
    template_category: TemplateCategory;
    status: ProjectStatus;
    cover_image_url: string;
    revision_limit: number;
    revisions_used: number;
    client_name: string;
  };
  downloadPolicy: {
    policy_mode: DownloadPolicyMode;
    allow_all_downloads: boolean;
    allow_zip_download: boolean;
    require_client_approval: boolean;
    require_verified_payment: boolean;
    is_approved: boolean;
    is_paid: boolean;
  };
  files: PublicDeliverableFile[];
  feedback: PublicFeedbackNote[];
}

export const PUBLIC_SHOWCASES: Record<string, PublicProjectPayload> = {
  'lumina-editorial': {
    slug: 'lumina-editorial',
    isDemoShowcase: true,
    studio: {
      name: 'Vance Architectural Studio',
      professionLabel: 'Architectural & Fashion Photography',
      contactEmail: 'hello@vancestudio.example',
      primaryColor: '#24262B',
      accentColor: '#315BDB',
    },
    project: {
      id: 'showcase-lumina-01',
      title: 'Lumina Concrete Pavilion — Autumn Campaign',
      description:
        'Full-resolution Leica 35mm architectural and fashion stills delivered for client review, favorite curation, and lossless 16-bit TIFF handover.',
      template_category: 'photography',
      status: 'in_review',
      cover_image_url: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
      revision_limit: 3,
      revisions_used: 1,
      client_name: 'Klara Atelier',
    },
    downloadPolicy: {
      policy_mode: 'after_approval',
      allow_all_downloads: true,
      allow_zip_download: true,
      require_client_approval: true,
      require_verified_payment: false,
      is_approved: false,
      is_paid: true,
    },
    files: [
      {
        id: 'file-lum-01',
        original_filename: 'LUMINA_PAVILION_HERO_01.TIF',
        file_extension: 'TIF',
        mime_type: 'image/tiff',
        file_size_bytes: 148204112,
        sha256_checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        current_version: 2,
        collection_name: 'Hero Plates',
        caption: 'Golden hour west colonnade — 16-bit uncompressed AdobeRGB master',
        preview_url: '/src/assets/images/showcase_photography_editorial_1795779083557.jpg',
        download_enabled: true,
      },
      {
        id: 'file-lum-02',
        original_filename: 'SWISS_EXHIBITION_KEY_VISUAL.PDF',
        file_extension: 'PDF',
        mime_type: 'application/pdf',
        file_size_bytes: 42190848,
        sha256_checksum: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
        current_version: 2,
        collection_name: 'Print Collateral',
        caption: 'Press-ready CMYK poster layout with 3mm bleed',
        preview_url: '/src/assets/images/showcase_graphic_poster_1795779084859.jpg',
        download_enabled: true,
      },
      {
        id: 'file-lum-03',
        original_filename: 'STATIONERY_TRAVERTINE_PLATE_04.DNG',
        file_extension: 'DNG',
        mime_type: 'image/x-adobe-dng',
        file_size_bytes: 68419200,
        sha256_checksum: '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae',
        current_version: 1,
        collection_name: 'Brand Collateral',
        caption: 'Medium-format RAW plate of matte obsidian stationery suite',
        preview_url: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
        download_enabled: true,
      },
    ],
    feedback: [
      {
        id: 'fb-lum-01',
        file_id: 'file-lum-01',
        author_name: 'Sarah Johnson (Client)',
        body: 'Shadow contrast along the concrete pillar looks balanced. Ready for final sign-off once plate 03 crops are confirmed.',
        video_timestamp_seconds: null,
        status: 'open',
        created_at: '2026-11-26T16:40:00Z',
        annotation: { x_percent: 48, y_percent: 42, marker_number: 1 },
      },
    ],
  },
  'studio-nova-brand': {
    slug: 'studio-nova-brand',
    isDemoShowcase: true,
    studio: {
      name: 'StudioNova Identity Lab',
      professionLabel: 'Brand Identity & Print Systems',
      contactEmail: 'brand@studionova.example',
      primaryColor: '#24262B',
      accentColor: '#315BDB',
    },
    project: {
      id: 'showcase-nova-01',
      title: 'Kinetix Architectural Brand Identity System',
      description:
        'Complete visual identity handover including vector emblem masters, travertine stationery mockups, typography hierarchy, and press-ready brand book.',
      template_category: 'brand_identity',
      status: 'approved',
      cover_image_url: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
      revision_limit: 3,
      revisions_used: 2,
      client_name: 'Kinetix Group',
    },
    downloadPolicy: {
      policy_mode: 'immediate',
      allow_all_downloads: true,
      allow_zip_download: true,
      require_client_approval: true,
      require_verified_payment: false,
      is_approved: true,
      is_paid: true,
    },
    files: [
      {
        id: 'file-nova-01',
        original_filename: 'KINETIX_BRAND_GUIDELINES_V3.PDF',
        file_extension: 'PDF',
        mime_type: 'application/pdf',
        file_size_bytes: 28940120,
        sha256_checksum: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
        current_version: 3,
        collection_name: 'Brand Guidelines',
        caption: '64-page brand guidelines book with clear-space and grid specs',
        preview_url: '/src/assets/images/showcase_brand_stationery_1795779084555.jpg',
        download_enabled: true,
      },
      {
        id: 'file-nova-02',
        original_filename: 'KINETIX_EXHIBITION_POSTER_GRID.AI',
        file_extension: 'AI',
        mime_type: 'application/postscript',
        file_size_bytes: 19284710,
        sha256_checksum: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
        current_version: 2,
        collection_name: 'Vector Masters',
        caption: 'Layered Adobe Illustrator vector artwork with outlined type',
        preview_url: '/src/assets/images/showcase_graphic_poster_1795779084859.jpg',
        download_enabled: true,
      },
    ],
    feedback: [
      {
        id: 'fb-nova-01',
        file_id: 'file-nova-01',
        author_name: 'Michael Chen (Client)',
        body: 'Foil edge tolerance and obsidian paper stock specs approved for print run.',
        video_timestamp_seconds: null,
        status: 'resolved',
        created_at: '2026-11-25T11:15:00Z',
        annotation: { x_percent: 32, y_percent: 58, marker_number: 1 },
      },
    ],
  },
  'northlight-cinema': {
    slug: 'northlight-cinema',
    isDemoShowcase: true,
    studio: {
      name: 'Northlight Film Collective',
      professionLabel: 'Commercial Videography & Color',
      contactEmail: 'post@northlight.example',
      primaryColor: '#24262B',
      accentColor: '#315BDB',
    },
    project: {
      id: 'showcase-cinema-01',
      title: 'Monolith Studio Film — Director Cut V2',
      description:
        'Anamorphic 4K graded screening room with time-coded client feedback notes and ProRes 422 HQ master release.',
      template_category: 'videography',
      status: 'in_review',
      cover_image_url: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
      revision_limit: 4,
      revisions_used: 2,
      client_name: 'Monolith Audio',
    },
    downloadPolicy: {
      policy_mode: 'after_approval_and_payment',
      allow_all_downloads: true,
      allow_zip_download: false,
      require_client_approval: true,
      require_verified_payment: true,
      is_approved: false,
      is_paid: false,
    },
    files: [
      {
        id: 'file-cin-01',
        original_filename: 'MONOLITH_CAMPAIGN_MASTER_4K_PRORES.MOV',
        file_extension: 'MOV',
        mime_type: 'video/quicktime',
        file_size_bytes: 4294967296,
        sha256_checksum: '7902699be42c8a8e46fbbb4501726517e86b22c56a189f7625a6da49081b2451',
        current_version: 2,
        collection_name: 'Master Cut',
        caption: '4K DCI 24fps Apple ProRes 422 HQ — Rec.709 graded master',
        preview_url: '/assets/aistudio/7821b00b4ccb0f7285b803bb3c258f0d_75557d3c.jpg',
        download_enabled: true,
      },
      {
        id: 'file-cin-02',
        original_filename: 'MONOLITH_A_CAM_BTS_RIG.JPG',
        file_extension: 'JPG',
        mime_type: 'image/jpeg',
        file_size_bytes: 18412900,
        sha256_checksum: '1290a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27aa1',
        current_version: 1,
        collection_name: 'Behind the Scenes',
        caption: 'On-set A-Cam rig operator & external director monitor feed',
        preview_url: '/assets/aistudio/600b78a21af6a6cd06a86caf3fdc18e4_a5b1a98f.jpg',
        download_enabled: true,
      },
    ],
    feedback: [
      {
        id: 'fb-cin-01',
        file_id: 'file-cin-01',
        author_name: 'Emma Wilson (Client)',
        body: 'At 00:42, the warm rim light highlight on the lens mount looks super clean. Keep this grade.',
        video_timestamp_seconds: 42,
        status: 'open',
        created_at: '2026-11-26T19:05:00Z',
      },
    ],
  },
  'pixelrise-web': {
    slug: 'pixelrise-web',
    isDemoShowcase: true,
    studio: {
      name: 'Pixel Rise Digital Craft',
      professionLabel: 'Web Design & Full-Stack Engineering',
      contactEmail: 'build@pixelrise.example',
      primaryColor: '#24262B',
      accentColor: '#315BDB',
    },
    project: {
      id: 'showcase-web-01',
      title: 'Pixel Rise Interactive Web Build & Design System',
      description:
        'Responsive React & TypeScript marketing launch, interactive 3D hero stage, live staging preview, and complete SHA-256 verified source archive handover.',
      template_category: 'web_design_dev',
      status: 'in_review',
      cover_image_url: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
      revision_limit: 3,
      revisions_used: 1,
      client_name: 'Pixel Rise Studio',
    },
    downloadPolicy: {
      policy_mode: 'immediate',
      allow_all_downloads: true,
      allow_zip_download: true,
      require_client_approval: false,
      require_verified_payment: false,
      is_approved: true,
      is_paid: true,
    },
    files: [
      {
        id: 'file-web-01',
        original_filename: 'PIXELRISE_HERO_DEVICE_SHOWCASE.PNG',
        file_extension: 'PNG',
        mime_type: 'image/png',
        file_size_bytes: 18420910,
        sha256_checksum: 'a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3',
        current_version: 2,
        collection_name: 'Device Staging',
        caption: 'Desktop hero landing composition with interactive 3D product stage',
        preview_url: '/assets/aistudio/230e306f9fc5c35cfe5e1062bf1ce7c3_eed91017.jpg',
        download_enabled: true,
      },
      {
        id: 'file-web-02',
        original_filename: 'PIXELRISE_FRONTEND_BUILD_V2.ZIP',
        file_extension: 'ZIP',
        mime_type: 'application/zip',
        file_size_bytes: 34812040,
        sha256_checksum: 'b5bb9d8014a0f9b1d61e21e796d78dccdf1352f23cd32812f4850b878ae4944c',
        current_version: 2,
        collection_name: 'Source & Portal',
        caption: 'Full-stack TypeScript codebase & live project status workspace build',
        preview_url: '/assets/aistudio/57b8ee1a9a9adb3616fb56daf9eba43e_af91e3ab.jpg',
        download_enabled: true,
      },
    ],
    feedback: [
      {
        id: 'fb-web-01',
        file_id: 'file-web-01',
        author_name: 'Maya Patel (Client)',
        body: 'Hero lighting and 132% growth callout scale cleanly across desktop and mobile viewports.',
        video_timestamp_seconds: null,
        status: 'open',
        created_at: '2026-11-27T10:15:00Z',
        annotation: { x_percent: 54, y_percent: 46, marker_number: 1 },
      },
    ],
  },
};
