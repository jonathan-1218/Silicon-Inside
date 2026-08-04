/**
 * Utility functions for parsing and formatting electrical unit values with SI engineering prefixes (k, M, m, u, n, p)
 */

export function parseEngineeringValue(input: string, defaultValue: number): number {
  if (!input || typeof input !== 'string') return defaultValue;

  const cleaned = input.trim().replace(/Ω|Ohm|ohms|V|v|A|a|F|f|Hz|hz|H|h/g, '').trim();
  if (cleaned === '') return defaultValue;

  const match = cleaned.match(/^([+-]?\d*(?:\.\d+)?)\s*([kKMmµunpG])?$/);
  if (!match) {
    const rawVal = parseFloat(cleaned);
    return isNaN(rawVal) ? defaultValue : rawVal;
  }

  const num = parseFloat(match[1]);
  if (isNaN(num)) return defaultValue;

  const prefix = match[2];
  if (!prefix) return num;

  switch (prefix) {
    case 'G': return num * 1e9;
    case 'M': return num * 1e6;
    case 'k':
    case 'K': return num * 1e3;
    case 'm': return num * 1e-3;
    case 'u':
    case 'µ': return num * 1e-6;
    case 'n': return num * 1e-9;
    case 'p': return num * 1e-12;
    default: return num;
  }
}

export function formatEngineeringValue(val: number, unit = ''): string {
  if (val === undefined || val === null || isNaN(val)) return `0 ${unit}`.trim();

  const abs = Math.abs(val);
  if (abs === 0) return `0 ${unit}`.trim();

  if (abs >= 1e6) {
    return `${(val / 1e6).toFixed(abs >= 10e6 ? 1 : 2)} M${unit}`.trim();
  }
  if (abs >= 1e3) {
    return `${(val / 1e3).toFixed(abs >= 10e3 ? 1 : 2)} k${unit}`.trim();
  }
  if (abs >= 1 || unit === 'V' || unit === 'Ω') {
    return `${val.toFixed(abs >= 10 ? 1 : 2)} ${unit}`.trim();
  }
  if (abs >= 1e-3) {
    return `${(val * 1e3).toFixed(1)} m${unit}`.trim();
  }
  if (abs >= 1e-6) {
    return `${(val * 1e6).toFixed(1)} µ${unit}`.trim();
  }
  if (abs >= 1e-9) {
    return `${(val * 1e9).toFixed(1)} n${unit}`.trim();
  }
  return `${(val * 1e12).toFixed(1)} p${unit}`.trim();
}
