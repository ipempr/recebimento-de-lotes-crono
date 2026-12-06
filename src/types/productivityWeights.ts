export interface ProductivityWeightsConfig {
  recebido: number;
  lido: number;
  informado: number;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_PRODUCTIVITY_WEIGHTS: ProductivityWeightsConfig = {
  recebido: 3,
  lido: 27,
  informado: 70
};

export const PRODUCTIVITY_WEIGHTS_STORAGE_KEY = 'lotes_productivity_weights';

export function roundWeightToOneDecimal(val: number): number {
  return Math.round(val * 10) / 10;
}

export function formatWeightPercent(val: number): string {
  const rounded = roundWeightToOneDecimal(Number.isFinite(val) ? val : 0);
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${formatted}%`;
}

export function sanitizeProductivityWeights(raw: any): ProductivityWeightsConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRODUCTIVITY_WEIGHTS };
  }

  const r = Number(raw.recebido);
  const l = Number(raw.lido);
  const i = Number(raw.informado);

  if (
    !Number.isFinite(r) ||
    !Number.isFinite(l) ||
    !Number.isFinite(i) ||
    r < 0 || r > 100 ||
    l < 0 || l > 100 ||
    i < 0 || i > 100
  ) {
    return { ...DEFAULT_PRODUCTIVITY_WEIGHTS };
  }

  const recebido = roundWeightToOneDecimal(r);
  const lido = roundWeightToOneDecimal(l);
  const informado = roundWeightToOneDecimal(i);

  const sumTenths = Math.round(recebido * 10) + Math.round(lido * 10) + Math.round(informado * 10);
  if (sumTenths !== 1000) {
    return { ...DEFAULT_PRODUCTIVITY_WEIGHTS };
  }

  const result: ProductivityWeightsConfig = {
    recebido,
    lido,
    informado
  };

  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) {
    result.updatedAt = raw.updatedAt.trim();
  }
  if (typeof raw.updatedBy === 'string' && raw.updatedBy.trim()) {
    result.updatedBy = raw.updatedBy.trim();
  }

  return result;
}
