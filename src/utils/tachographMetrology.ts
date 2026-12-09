export type ReadingMode = 'AGUARDANDO' | 'DISCO' | 'FITA';
export type DisplacementMode = 'none' | 'disco' | 'fita';
export type DiskDisplacementType = 'base' | 'topo';
export type AssayStatus = 'APROVADO' | 'REPROVADO';

export interface DiskPointResult {
  id: '125' | '140' | '180';
  label: string;
  calculatedSpeed: number;
  status: AssayStatus;
}

export interface TapeReadingResult {
  calculatedSpeed: number;
  status: AssayStatus;
}

export interface DiskDisplacementResult {
  type: DiskDisplacementType;
  errorKm: number;
  isRejected: boolean;
}

export interface TachographEvaluation {
  mode: ReadingMode;
  micrometerValue: number | null;
  frequencyValue: number | null;
  diskDisplacement: DiskDisplacementResult | null;
  diskResults: DiskPointResult[] | null;
  tapeResult: TapeReadingResult | null;
}

// Fixed internal metrological constants (hidden from UI per specification)
const INTERNAL_REFERENCE_SPEED_KMH = 50;
const DISK_POINT_125_PULSES = 3320;
const DISK_POINT_140_PULSES = 3040;
const DISK_POINT_180_PULSES = 3000;

const DISK_DISPLACEMENT_LIMIT_KM = 4.0;
const DISK_DIFF_MIN = -4.0;
const DISK_DIFF_MAX = 4.1;
const TAPE_DIFF_MIN = -4.0;
const TAPE_DIFF_MAX = 4.0;

// Guard against IEEE-754 boundary rounding noise (e.g., 54.1 - 50 === 4.1000000000000014)
const FLOAT_EPSILON = 1e-9;

/**
 * Sanitizes integer input to strictly allow up to 5 digits (^\d{0,5}$).
 */
export function sanitizeFiveDigitInteger(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 5);
}

/**
 * Sanitizes decimal input for displacement fields (accepts digits and a single comma or dot).
 */
export function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  let separatorFound = false;
  let result = '';
  for (const ch of cleaned) {
    if (ch === '.' || ch === ',') {
      if (!separatorFound) {
        separatorFound = true;
        result += ch;
      }
    } else {
      result += ch;
    }
  }
  return result;
}

/**
 * Parses a pt-BR or standard decimal string into a finite number (or null if empty/invalid).
 */
export function parseNumericValue(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '' || normalized === '.') return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Formats a number in pt-BR with exactly 2 decimal places.
 */
export function formatPtBrTwoDecimals(value: number): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Formats capture timestamp as leitura-AAAA-MM-DD_HH-MM-SS.jpg.
 */
export function formatCaptureFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `leitura-${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}.jpg`;
}

export interface EvaluationInput {
  micrometerRaw: string;
  frequencyRaw: string;
  displacementMode: DisplacementMode;
  diskDisplacementType: DiskDisplacementType;
  baseRaw: string;
  pulsosRefRaw: string;
  ampInicialRaw: string;
  ampFinalRaw: string;
}

/**
 * Evaluates all metrological rules with full internal floating-point precision.
 */
export function evaluateTachographReading(input: EvaluationInput): TachographEvaluation {
  const micrometerParsed = parseNumericValue(input.micrometerRaw);
  const micrometerValue =
    micrometerParsed !== null && micrometerParsed > 0 ? Math.trunc(micrometerParsed) : null;

  let mode: ReadingMode = 'AGUARDANDO';
  if (micrometerValue !== null) {
    mode = micrometerValue <= 6000 ? 'DISCO' : 'FITA';
  }

  const frequencyParsed = parseNumericValue(input.frequencyRaw);
  const frequencyValue =
    frequencyParsed !== null && frequencyParsed > 0 ? Math.trunc(frequencyParsed) : null;

  const baseVal = parseNumericValue(input.baseRaw);
  const pulsosRefVal = parseNumericValue(input.pulsosRefRaw);
  const ampInicialVal = parseNumericValue(input.ampInicialRaw) ?? 0;
  const ampFinalVal = parseNumericValue(input.ampFinalRaw) ?? 0;

  // 1. Disk displacement evaluation (independent of micrometer value)
  let diskDisplacement: DiskDisplacementResult | null = null;
  if (
    input.displacementMode === 'disco' &&
    baseVal !== null &&
    baseVal > 0 &&
    pulsosRefVal !== null &&
    pulsosRefVal > 0
  ) {
    const baseRatio = (baseVal * 20) / pulsosRefVal;
    const errorKm =
      input.diskDisplacementType === 'topo'
        ? baseRatio - (ampFinalVal - ampInicialVal)
        : baseRatio;

    diskDisplacement = {
      type: input.diskDisplacementType,
      errorKm,
      isRejected: errorKm > DISK_DISPLACEMENT_LIMIT_KM + FLOAT_EPSILON
    };
  }

  // 2. Disk reading evaluation (1 <= micrometerValue <= 6000)
  let diskResults: DiskPointResult[] | null = null;
  if (mode === 'DISCO' && micrometerValue !== null) {
    const pulsos20km = micrometerValue * 20;

    const buildDiskPoint = (
      id: '125' | '140' | '180',
      label: string,
      divisor: number
    ): DiskPointResult => {
      const calculatedSpeed = pulsos20km / divisor + 40;
      const internalDiff = calculatedSpeed - INTERNAL_REFERENCE_SPEED_KMH;
      const isRejected =
        internalDiff < DISK_DIFF_MIN - FLOAT_EPSILON ||
        internalDiff > DISK_DIFF_MAX + FLOAT_EPSILON;
      return {
        id,
        label,
        calculatedSpeed,
        status: isRejected ? 'REPROVADO' : 'APROVADO'
      };
    };

    diskResults = [
      buildDiskPoint('125', 'Disco 125 km/h', DISK_POINT_125_PULSES),
      buildDiskPoint('140', 'Disco 140 km/h', DISK_POINT_140_PULSES),
      buildDiskPoint('180', 'Disco 180 km/h', DISK_POINT_180_PULSES)
    ];
  }

  // 3. Tape reading evaluation (micrometerValue > 6000 and frequencyValue > 0)
  let tapeResult: TapeReadingResult | null = null;
  if (mode === 'FITA' && micrometerValue !== null && frequencyValue !== null) {
    const hasTapeDisplacement = input.displacementMode === 'fita';
    const effectiveBase = baseVal !== null && baseVal > 0 ? baseVal : 0;
    const somaFita = hasTapeDisplacement ? micrometerValue + effectiveBase : 0;
    const calculatedSpeed = hasTapeDisplacement
      ? (somaFita * 60) / frequencyValue
      : (micrometerValue * 60) / frequencyValue;

    const internalDiff = calculatedSpeed - INTERNAL_REFERENCE_SPEED_KMH;
    const isRejected =
      internalDiff < TAPE_DIFF_MIN - FLOAT_EPSILON ||
      internalDiff > TAPE_DIFF_MAX + FLOAT_EPSILON;

    tapeResult = {
      calculatedSpeed,
      status: isRejected ? 'REPROVADO' : 'APROVADO'
    };
  }

  return {
    mode,
    micrometerValue,
    frequencyValue,
    diskDisplacement,
    diskResults,
    tapeResult
  };
}
