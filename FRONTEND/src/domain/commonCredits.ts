/** School-wide common-required rules; every 115 curriculum map lists the same structure. */
export const COMMON_TOTAL = 32;

export const COMMON_PARTS = {
    chinese: { label: '中文', min: 4 },
    english: { label: '英文', min: 6 },
    ge: { label: '通識', min: 18 },
    pe: { label: '體育', min: 4 },
} as const;
export type CommonPart = keyof typeof COMMON_PARTS;

/** GE areas: a min must be reached, a max caps what counts toward GE. Area minimums never cap. */
export const GE_AREAS: Record<GeArea, { label: string; min?: number; max?: number }> = {
    humanities: { label: '人文藝術', min: 2 },
    social: { label: '社會科學', min: 2 },
    natural: { label: '自然科學', min: 2 },
    logic: { label: '邏輯運算', min: 2 },
    cross: { label: '跨域探索', min: 4 },
    selfStudy: { label: '自主學習', max: 4 },
    other: { label: '其他通識' },
};
export type GeArea = 'humanities' | 'social' | 'natural' | 'logic' | 'cross' | 'selfStudy' | 'other';
export const GE_AREA_KEYS = Object.keys(GE_AREAS) as GeArea[];

/**
 * GE course code → area, by the first two characters. The course data has no area field, so this is an inference:
 * 01–06 are the six GE clusters, 0A/0H/0N/0S are college-run courses. Edit here to re-sort a cluster.
 */
export const GE_PREFIX_AREA: Record<string, GeArea> = {
    '01': 'humanities',
    '02': 'humanities',
    '03': 'social',
    '04': 'social',
    '05': 'logic',
    '06': 'natural',
    '0A': 'cross',
    '0H': 'cross',
    '0N': 'cross',
    '0S': 'cross',
};

export type CommonSlot = Exclude<CommonPart, 'ge'> | `ge:${GeArea}`;
export const COMMON_SLOTS: CommonSlot[] = ['chinese', 'english', ...GE_AREA_KEYS.map((a) => `ge:${a}` as const), 'pe'];

export const slotLabel = (slot: CommonSlot) =>
    slot.startsWith('ge:') ? `通識 · ${GE_AREAS[slot.slice(3) as GeArea].label}` : COMMON_PARTS[slot as Exclude<CommonPart, 'ge'>].label;

export const parseCommonSlot = (v: unknown): CommonSlot | undefined => COMMON_SLOTS.find((s) => s === v);

const COMMON_COURSE_PREFIX: Record<string, CommonSlot> = { '00UA': 'chinese', '00UB': 'english' };

/** Which common-required slot a course fills, or null when it is not a common course. */
export function commonSlotOf(c: { code: string; name: string; type: string }): CommonSlot | null {
    if (c.type === '體育') return 'pe';
    if (c.type === '通識') {
        if (c.name.startsWith('自主學習')) return 'ge:selfStudy';
        return `ge:${GE_PREFIX_AREA[c.code.slice(0, 2)] ?? 'other'}`;
    }
    if (c.type === '共同') return COMMON_COURSE_PREFIX[c.code.slice(0, 4)] ?? (c.name.includes('英文') ? 'english' : 'chinese');
    return null;
}
