export interface NotificationRulesConfig {
  prazoBaseDias: number;
  toleranciaCorreiosDias: number;
  ncPercentualMinimo: number;
  atrasoMinimoLotes: number;
  perdaoAtrasoAtivo: boolean;
  perdaoAtrasoDias: number;
  perdaoNcAtivo: boolean;
  perdaoNcDias: number;
}

export const DEFAULT_NOTIFICATION_RULES: NotificationRulesConfig = {
  prazoBaseDias: 10,
  toleranciaCorreiosDias: 7,
  ncPercentualMinimo: 10,
  atrasoMinimoLotes: 3,
  perdaoAtrasoAtivo: true,
  perdaoAtrasoDias: 90,
  perdaoNcAtivo: true,
  perdaoNcDias: 180
};

export const NOTIFICATION_RULES_STORAGE_KEY = 'lotes_notification_rules';

function clampInt(val: any, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(val: any, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Number(n.toFixed(2))));
}

export function sanitizeNotificationRules(raw: any): NotificationRulesConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_NOTIFICATION_RULES };
  }
  return {
    prazoBaseDias: clampInt(raw.prazoBaseDias, DEFAULT_NOTIFICATION_RULES.prazoBaseDias, 1, 365),
    toleranciaCorreiosDias: clampInt(raw.toleranciaCorreiosDias, DEFAULT_NOTIFICATION_RULES.toleranciaCorreiosDias, 0, 365),
    ncPercentualMinimo: clampFloat(raw.ncPercentualMinimo, DEFAULT_NOTIFICATION_RULES.ncPercentualMinimo, 0, 100),
    atrasoMinimoLotes: clampInt(raw.atrasoMinimoLotes, DEFAULT_NOTIFICATION_RULES.atrasoMinimoLotes, 1, 100),
    perdaoAtrasoAtivo: typeof raw.perdaoAtrasoAtivo === 'boolean' ? raw.perdaoAtrasoAtivo : DEFAULT_NOTIFICATION_RULES.perdaoAtrasoAtivo,
    perdaoAtrasoDias: clampInt(raw.perdaoAtrasoDias, DEFAULT_NOTIFICATION_RULES.perdaoAtrasoDias, 1, 3650),
    perdaoNcAtivo: typeof raw.perdaoNcAtivo === 'boolean' ? raw.perdaoNcAtivo : DEFAULT_NOTIFICATION_RULES.perdaoNcAtivo,
    perdaoNcDias: clampInt(raw.perdaoNcDias, DEFAULT_NOTIFICATION_RULES.perdaoNcDias, 1, 3650)
  };
}
