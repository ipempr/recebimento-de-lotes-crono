export interface AnnouncementBanner {
  id: string;
  title: string;
  imageUrl: string;
  startDate: string; // YYYY-MM-DD (data de postagem)
  endDate: string; // YYYY-MM-DD (data de retirada)
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export type AnnouncementLifecycleStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'PAUSED';

export const ANNOUNCEMENTS_STORAGE_KEY = 'lotes_announcements_v1';
export const ANNOUNCEMENTS_SEEDED_KEY = 'lotes_announcements_seeded_v1';
export const DISMISSED_ANNOUNCEMENTS_STORAGE_KEY = 'lotes_dismissed_announcements_v1';

export const ROBERTO_BANNER_ID = 'banner_homenagem_roberto';
export const ROBERTO_BANNER_IMAGE_PATH = '/assets/aistudio/Gemini_Generated_Image_9zt4wt9zt4wt9zt4_7e422e93.jpeg';

export const ANNOUNCEMENT_LIMITS = {
  TITLE_MAX_LENGTH: 200,
  IMAGE_URL_MAX_LENGTH: 700000,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  CREATED_BY_MAX_LENGTH: 320
} as const;

export function getLocalTodayIso(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return getLocalTodayIso();
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  return getLocalTodayIso(d);
}

export function formatIsoDateBr(isoDate: string): string {
  if (!isoDate || !ANNOUNCEMENT_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function createDefaultRobertoBanner(referenceDate: Date = new Date()): AnnouncementBanner {
  const today = getLocalTodayIso(referenceDate);
  const endDate = addDaysToIsoDate(today, 7);
  const nowIso = referenceDate.toISOString();
  return {
    id: ROBERTO_BANNER_ID,
    title: 'Homenagem ao Roberto',
    imageUrl: ROBERTO_BANNER_IMAGE_PATH,
    startDate: today,
    endDate,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: 'Administrador'
  };
}

export function getAnnouncementStatus(
  banner: AnnouncementBanner,
  todayIso: string = getLocalTodayIso()
): AnnouncementLifecycleStatus {
  if (!banner.active) return 'PAUSED';
  if (banner.startDate && todayIso < banner.startDate) return 'SCHEDULED';
  if (banner.endDate && todayIso > banner.endDate) return 'EXPIRED';
  return 'ACTIVE';
}

export function isAnnouncementCurrentlyVisible(
  banner: AnnouncementBanner,
  todayIso: string = getLocalTodayIso()
): boolean {
  if (!banner || !banner.active) return false;
  if (!banner.imageUrl || !banner.imageUrl.trim()) return false;
  if (!ANNOUNCEMENT_LIMITS.DATE_PATTERN.test(banner.startDate || '')) return false;
  if (!ANNOUNCEMENT_LIMITS.DATE_PATTERN.test(banner.endDate || '')) return false;
  return todayIso >= banner.startDate && todayIso <= banner.endDate;
}

export function sortAnnouncements(items: AnnouncementBanner[]): AnnouncementBanner[] {
  const todayIso = getLocalTodayIso();
  const priority: Record<AnnouncementLifecycleStatus, number> = {
    ACTIVE: 0,
    SCHEDULED: 1,
    PAUSED: 2,
    EXPIRED: 3
  };
  return [...items].sort((a, b) => {
    const pa = priority[getAnnouncementStatus(a, todayIso)];
    const pb = priority[getAnnouncementStatus(b, todayIso)];
    if (pa !== pb) return pa - pb;
    const dateDiff = (b.startDate || '').localeCompare(a.startDate || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
  });
}

export function sanitizeAnnouncementInput(input: {
  title: string;
  imageUrl: string;
  startDate: string;
  endDate: string;
  active: boolean;
  createdBy?: string;
  createdAt?: string;
}): Omit<AnnouncementBanner, 'id'> {
  const nowIso = new Date().toISOString();
  const cleanTitle = input.title.trim().slice(0, ANNOUNCEMENT_LIMITS.TITLE_MAX_LENGTH);
  const cleanImageUrl = input.imageUrl.trim().slice(0, ANNOUNCEMENT_LIMITS.IMAGE_URL_MAX_LENGTH);
  const cleanStart = input.startDate.trim();
  const cleanEnd = input.endDate.trim();
  const cleanCreatedBy = (input.createdBy || 'Administrador').trim().slice(0, ANNOUNCEMENT_LIMITS.CREATED_BY_MAX_LENGTH);

  return {
    title: cleanTitle,
    imageUrl: cleanImageUrl,
    startDate: cleanStart,
    endDate: cleanEnd,
    active: Boolean(input.active),
    createdAt: input.createdAt || nowIso,
    updatedAt: nowIso,
    createdBy: cleanCreatedBy
  };
}

export function isValidBannerImageSrc(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.length > ANNOUNCEMENT_LIMITS.IMAGE_URL_MAX_LENGTH) return false;
  return (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

export function readDismissedBannerIds(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function addDismissedBannerId(bannerId: string): string[] {
  const current = readDismissedBannerIds();
  if (current.includes(bannerId)) return current;
  const next = [...current, bannerId].slice(-100);
  try {
    localStorage.setItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function clearDismissedBannerIds(): void {
  try {
    localStorage.removeItem(DISMISSED_ANNOUNCEMENTS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function compressBannerImageFile(
  file: File,
  maxDimension: number = 1100,
  maxDataUrlChars: number = 480000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem selecionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Navegador sem suporte para otimização de imagem.'));
          return;
        }

        const attemptEncode = (w: number, h: number, quality: number): string => {
          canvas.width = w;
          canvas.height = h;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL('image/jpeg', quality);
        };

        const attempts: Array<[number, number]> = [
          [1, 0.86],
          [1, 0.76],
          [0.85, 0.72],
          [0.7, 0.65],
          [0.55, 0.58]
        ];

        for (const [scale, quality] of attempts) {
          const w = Math.max(1, Math.round(width * scale));
          const h = Math.max(1, Math.round(height * scale));
          const encoded = attemptEncode(w, h, quality);
          if (encoded.length <= maxDataUrlChars) {
            resolve(encoded);
            return;
          }
        }

        reject(new Error('A imagem continuou muito grande após otimização. Escolha uma imagem menor.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
