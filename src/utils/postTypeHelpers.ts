import { POST_TYPES, Position } from '../types';
import { toPersianDigits } from './formatters';

export const POST_TYPE_COLORS = [
  '#7c3aed', // violet
  '#2563eb', // blue
  '#059669', // emerald
  '#d97706', // amber
  '#dc2626', // red
  '#0891b2', // cyan
  '#db2777', // pink
  '#4f46e5', // indigo
  '#0d9488', // teal
  '#ea580c', // orange
  '#65a30d', // lime
  '#9333ea', // purple
  '#0284c7', // sky
  '#be123c', // rose
  '#b45309'  // brown-amber
];

export function isNumericPostTypeCode(code: string): boolean {
  return /^\d+$/.test(code);
}

export function comparePostTypeCodes(a: string, b: string): number {
  if (a === 'NONE' && b !== 'NONE') return 1;
  if (b === 'NONE' && a !== 'NONE') return -1;
  const aIsNum = isNumericPostTypeCode(a);
  const bIsNum = isNumericPostTypeCode(b);
  if (aIsNum && bIsNum) {
    const diff = Number(a) - Number(b);
    if (diff !== 0) return diff;
    return a.localeCompare(b, 'en');
  }
  if (aIsNum && !bIsNum) return -1;
  if (!aIsNum && bIsNum) return 1;
  return a.localeCompare(b, 'fa');
}

export function formatPostTypeDisplayLabel(code: string, name: string): string {
  const cleanCode = code.trim();
  const cleanName = name.trim();
  if (!cleanCode || cleanCode === 'NONE') return 'فاقد کد';
  if (isNumericPostTypeCode(cleanCode)) {
    return cleanName
      ? `کد ${toPersianDigits(cleanCode)} - ${cleanName}`
      : `کد ${toPersianDigits(cleanCode)}`;
  }
  return cleanName && cleanName !== cleanCode ? `${cleanCode} - ${cleanName}` : cleanCode;
}

export function formatPostTypeShortLabel(code: string, name = ''): string {
  const cleanCode = code.trim();
  if (!cleanCode || cleanCode === 'NONE') return 'فاقد کد';
  if (isNumericPostTypeCode(cleanCode)) {
    return `کد ${toPersianDigits(cleanCode)}`;
  }
  return name.trim() || cleanCode;
}

export function formatPostTypePercentText(count: number, total: number): string {
  if (total <= 0 || count <= 0) return '۰٪';
  const exactPct = (count / total) * 100;
  if (exactPct < 1) return '< ۱٪';
  return `${toPersianDigits(Math.round(exactPct))}٪`;
}

export function buildPostTypeNameMap(positions: readonly Position[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const pt of POST_TYPES) {
    if (pt.name && pt.name.trim()) {
      map.set(pt.code, pt.name.trim());
    }
  }
  const freqByCode = new Map<string, Map<string, number>>();
  for (let i = 0; i < positions.length; i += 1) {
    const p = positions[i];
    const code = p.postType ? p.postType.trim() : '';
    const nm = p.postTypeName ? p.postTypeName.trim() : '';
    if (!code || !nm) continue;
    let freq = freqByCode.get(code);
    if (!freq) {
      freq = new Map<string, number>();
      freqByCode.set(code, freq);
    }
    freq.set(nm, (freq.get(nm) || 0) + 1);
  }
  freqByCode.forEach((freq, code) => {
    let bestName = '';
    let bestCount = -1;
    freq.forEach((cnt, nm) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestName = nm;
      }
    });
    if (bestName) map.set(code, bestName);
  });
  return map;
}

export function getPostTypeName(
  code: string | undefined,
  nameMap?: ReadonlyMap<string, string>,
  explicitName?: string
): string {
  const cleanCode = (code || '').trim();
  if (!cleanCode || cleanCode === 'NONE') return '';
  if (explicitName && explicitName.trim()) return explicitName.trim();
  if (nameMap?.has(cleanCode)) return nameMap.get(cleanCode) || '';
  const fallback = POST_TYPES.find(pt => pt.code === cleanCode);
  return fallback?.name?.trim() || '';
}

export function getPostTypeCodesFromPositions(
  positions: readonly Position[],
  includeDefaultFallback = false
): string[] {
  const set = new Set<string>();
  for (let i = 0; i < positions.length; i += 1) {
    const code = (positions[i].postType || '').trim();
    if (code) set.add(code);
  }
  if (includeDefaultFallback && set.size === 0) {
    for (const pt of POST_TYPES) {
      set.add(pt.code);
    }
  }
  return Array.from(set).sort(comparePostTypeCodes);
}

export function buildPostTypeStatsFromCounts(
  countsMap: ReadonlyMap<string, number>,
  noneCount: number,
  nameMap: ReadonlyMap<string, string>,
  colors: readonly string[] = POST_TYPE_COLORS
) {
  const items: Array<{ code: string; name: string; count: number }> = [];
  if (noneCount > 0) {
    items.push({ code: 'NONE', name: 'فاقد کد', count: noneCount });
  }
  countsMap.forEach((count, code) => {
    if (count > 0) {
      items.push({
        code,
        name: nameMap.get(code) || '',
        count
      });
    }
  });
  return items
    .sort((a, b) => comparePostTypeCodes(a.code, b.code))
    .map((item, idx) => ({
      ...item,
      label: formatPostTypeDisplayLabel(item.code, item.name),
      color: item.code === 'NONE' ? '#64748b' : colors[idx % colors.length]
    }));
}
