import buildingsData from '../data/campusBuildings.json';

export interface BuildingGisInfo {
  campus: string;
  buildingId: string;
  buildingName: string;
  buildingCode: string;
  prefixes: string[];
  aliases: string[];
  relX: number;
  relY: number;
  lat: number;
  lng: number;
  spaceConfig: string;
}

export interface ResolvedLocation {
  raw: string;
  campus: string;
  buildingId: string | null;
  buildingName: string | null;
  buildingCode: string | null;
  floor: number | null;
  floorText: string | null;
  roomName: string;
  coordinates: {
    lat: number;
    lng: number;
    relX: number;
    relY: number;
  } | null;
  isSelfArranged: boolean;
  isOffCampus: boolean;
}

export const BUILDINGS: BuildingGisInfo[] = buildingsData as BuildingGisInfo[];
const BUILDING_BY_ID = new Map<string, BuildingGisInfo>(BUILDINGS.map((b) => [b.buildingId, b]));

interface Rule {
  campus: '和平' | '公館' | '校外' | null;
  pattern: RegExp;
  buildingId: string;
}

const RULES: Rule[] = [
  // --- 和平校區 ---
  { campus: '和平', pattern: /^(特[0-9]+.*|國語中心.*|譯[0-9]+.*|博[0-9]+.*)$/, buildingId: 'HP2_BOAI' },
  {
    campus: '和平',
    pattern:
      /^(工[0-9]+.*|TA[0-9]+.*|科技系TA.*|電機.*|科工學院.*|人資發展研討室.*|電腦實驗室TA.*|多媒體與通訊實驗室.*|CAD\/CAM.*|製作教室B.*|工教系一般教室.*)$/,
    buildingId: 'HP2_TECH',
  },
  { campus: '和平', pattern: /^(科技系T[BCD].*|機[0-9]+.*|機電.*|汽車.*|能源應用工場.*)$/, buildingId: 'HP2_MECH' },
  {
    campus: '和平',
    pattern:
      /^(知音劇場|表藝中心|綜[0-9]+.*|綜[0-9]+樓.*|東亞系第三教室|圖傳系.*|視聽教室|新媒體專業教室|影視錄影棚|設計系.*|B810.*)$/,
    buildingId: 'HP2_SYNTH',
  },
  { campus: '和平', pattern: /^美術館.*$/, buildingId: 'HP2_MUSEUM' },
  { campus: '和平', pattern: /^(美[0-9]+.*|美B.*)$/, buildingId: 'HP1_ART' },
  { campus: '和平', pattern: /^(音樂系.*|音[0-9]+.*|樂研[一二三四五].*)$/, buildingId: 'HP1_MUSIC_DEPT' },
  { campus: '和平', pattern: /^(民音.*|音樂學院.*)$/, buildingId: 'HP1_MUSIC_COL' },
  {
    campus: '和平',
    pattern: /^(體育館一.*|金牌講堂|武術房一|桌球室|體操房|重量訓練室一|體0[0-9]+.*|行健閣|[大小]韻律教室)$/,
    buildingId: 'HP1_GYM',
  },
  { campus: '和平', pattern: /^游泳館.*$/, buildingId: 'HP1_SWIM' },
  { campus: '和平', pattern: /^操場一$/, buildingId: 'HP1_FIELD' },
  { campus: '和平', pattern: /^室外籃球場一$/, buildingId: 'HP1_BB_COURT' },
  { campus: '和平', pattern: /^網球場一$/, buildingId: 'HP1_TENNIS_COURT' },
  { campus: '和平', pattern: /^(研討[一二三四五六七八1-8]|誠[0-9]+.*)$/, buildingId: 'HP1_CHENG' },
  { campus: '和平', pattern: /^正[0-9]+.*$/, buildingId: 'HP1_ZHENG' },
  { campus: '和平', pattern: /^勤[0-9]+.*$/, buildingId: 'HP1_QIN' },
  { campus: '和平', pattern: /^樸[0-9]+.*$/, buildingId: 'HP1_PU' },
  { campus: '和平', pattern: /^(教[0-9]+.*|教育大樓.*)$/, buildingId: 'HP2_EDU' },
  { campus: '和平', pattern: /^(進[0-9]+.*|進修學院.*)$/, buildingId: 'HP2_EXT' },
  { campus: '和平', pattern: /^雲[0-9]+.*$/, buildingId: 'OUT_YUNHE' },
  { campus: '和平', pattern: /^青田.*$/, buildingId: 'OUT_QINGTIAN' },
  { campus: '和平', pattern: /^泰順.*$/, buildingId: 'OUT_TAISHUN' },

  // --- 公館校區 ---
  { campus: '公館', pattern: /^(理圖[0-9]+.*|AP[0-9]+.*|應科.*)$/, buildingId: 'GG_SCI_APP' },
  { campus: '公館', pattern: /^(科教大樓.*|SE[0-9]+.*)$/, buildingId: 'GG_SCIEDU' },
  { campus: '公館', pattern: /^數學館.*$/, buildingId: 'GG_MATH' },
  { campus: '公館', pattern: /^(綜合館.*|研0[0-9]+.*)$/, buildingId: 'GG_SYNTH' },
  { campus: '公館', pattern: /^行[0-9]+.*$/, buildingId: 'GG_ADMIN' },
  { campus: '公館', pattern: /^體育館二.*$/, buildingId: 'GG_GYM' },
  { campus: '公館', pattern: /^操場二$/, buildingId: 'GG_FIELD' },
  { campus: '公館', pattern: /^網球場二$/, buildingId: 'GG_TENNIS' },
  { campus: '公館', pattern: /^籃球場$/, buildingId: 'GG_BB_COURT' },
  { campus: '公館', pattern: /^排網球場$/, buildingId: 'GG_VB' },
  { campus: '公館', pattern: /^重量訓練室二$/, buildingId: 'GG_SPORTS' },
  { campus: '公館', pattern: /^中正堂$/, buildingId: 'GG_ZHONGZHENG' },
  { campus: '公館', pattern: /^[ＳS][0-9]+.*$/, buildingId: 'GG_S' },
  { campus: '公館', pattern: /^[ＢB][0-9]+.*$/, buildingId: 'GG_SCI_B' },
  { campus: '公館', pattern: /^[ＣC][0-9]+.*$/, buildingId: 'GG_SCI_C' },
  { campus: '公館', pattern: /^[ＤD][0-9]+.*$/, buildingId: 'GG_SCI_D' },
  { campus: '公館', pattern: /^[ＥE][0-9]+.*$/, buildingId: 'GG_SCI_E' },
  { campus: '公館', pattern: /^[ＦF][0-9]+.*$/, buildingId: 'GG_SCI_F' },
];

/**
 * Extracts the floor number from room string.
 * Returns negative numbers for basements (-1 for B1, -2 for B2).
 */
export function extractFloor(roomStr: string): number | null {
  // 1. Explicit B1 / B2 or B101 / B201 (not preceded by letter like TB)
  const bMatch = /(?:^|[^a-zA-Z])B([1-9])(?:[0-9]{2})?(?![0-9])/i.exec(roomStr);
  if (bMatch) return -parseInt(bMatch[1]!, 10);

  // 2. Explicit 4F / 3樓 / 10F
  const fMatch = /([0-9]+)\s*[F樓]/i.exec(roomStr);
  if (fMatch) return parseInt(fMatch[1]!, 10);

  // 3. Room like 6A / 2B教室
  const roomLetterMatch = /([0-9]+)[A-Za-z]\s*教室/.exec(roomStr);
  if (roomLetterMatch) return parseInt(roomLetterMatch[1]!, 10);

  // 4. 3-4 digit room numbers (e.g. 101, 1004, 310, 002)
  const numMatch = /([0-9]{3,4})/.exec(roomStr);
  if (numMatch) {
    const num = parseInt(numMatch[1]!, 10);
    if (num < 100) return -1; // 001~099 -> B1
    return Math.floor(num / 100);
  }

  return null;
}

/** Metres per degree near NTNU (latitude ≈ 25.02°N): one degree of latitude, and one of longitude scaled by cos(lat). */
const M_PER_DEG_LAT = 110_950;
const M_PER_DEG_LNG = 100_870;

type LatLng = { lat: number; lng: number };

/** Manhattan (|Δnorth| + |Δeast|) walking estimate in metres between two points. */
export function manhattanMeters(a: LatLng, b: LatLng): number {
  return Math.abs(a.lat - b.lat) * M_PER_DEG_LAT + Math.abs(a.lng - b.lng) * M_PER_DEG_LNG;
}

export type CampusGroup = '和平' | '公館';

/** 和平(一), 和平(二) and the off-campus sites near 和平 (雲和、青田、泰順) are one walkable group; 公館 is the other. */
export function campusGroup(campus: string): CampusGroup {
  return campus.startsWith('公館') ? '公館' : '和平';
}

export function formatFloor(floor: number | null): string | null {
  if (floor === null) return null;
  return floor < 0 ? `B${Math.abs(floor)}` : `${floor}F`;
}

/**
 * Resolves a raw NTNU course location string (e.g. "和平 誠101", "公館 Ｓ101", "和平 工501(TA501)")
 * into structured GIS building coordinates and indoor floor details.
 */
export function resolveLocation(rawLocation: string): ResolvedLocation {
  const trimmed = (rawLocation ?? '').trim();
  const isSelfArranged = trimmed.includes('自排');
  const isOffCampus = trimmed === '校外教室' || trimmed.startsWith('校外');

  // Split campus prefix (和平 / 公館 / 校外)
  const parts = trimmed.split(/\s+/);
  let campusPrefix: '和平' | '公館' | '校外' | null = null;
  let roomPart = trimmed;

  if (parts.length > 1 && ['和平', '公館', '校外'].includes(parts[0]!)) {
    campusPrefix = parts[0] as '和平' | '公館' | '校外';
    roomPart = parts.slice(1).join(' ');
  }

  const floor = isSelfArranged ? null : extractFloor(roomPart);
  const floorText = formatFloor(floor);

  if (isSelfArranged || isOffCampus) {
    return {
      raw: trimmed,
      campus: campusPrefix ? (campusPrefix === '公館' ? '公館校區' : campusPrefix === '和平' ? '和平校區' : '校外') : '校外',
      buildingId: null,
      buildingName: isSelfArranged ? '教室自排' : '校外教室',
      buildingCode: null,
      floor: null,
      floorText: null,
      roomName: roomPart,
      coordinates: null,
      isSelfArranged,
      isOffCampus,
    };
  }

  // Find matching rule
  let matchedBuildingId: string | null = null;
  for (const rule of RULES) {
    if (rule.campus === null || rule.campus === campusPrefix) {
      if (rule.pattern.test(roomPart)) {
        matchedBuildingId = rule.buildingId;
        break;
      }
    }
  }

  const building = matchedBuildingId ? BUILDING_BY_ID.get(matchedBuildingId) ?? null : null;

  return {
    raw: trimmed,
    campus: building?.campus ?? (campusPrefix ? `${campusPrefix}校區` : '未知'),
    buildingId: building?.buildingId ?? null,
    buildingName: building?.buildingName ?? null,
    buildingCode: building?.buildingCode ?? null,
    floor,
    floorText,
    roomName: roomPart,
    coordinates: building
      ? {
          lat: building.lat,
          lng: building.lng,
          relX: building.relX,
          relY: building.relY,
        }
      : null,
    isSelfArranged: false,
    isOffCampus: false,
  };
}
