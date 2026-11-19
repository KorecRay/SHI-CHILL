import { describe, expect, it } from 'vitest';
import { extractFloor, formatFloor, resolveLocation } from '../../src/domain/campusGis';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('campusGis - floor extractor', () => {
  it('extracts normal classroom floors from room number', () => {
    expect(extractFloor('誠101')).toBe(1);
    expect(extractFloor('誠402')).toBe(4);
    expect(extractFloor('教310')).toBe(3);
    expect(extractFloor('教1004')).toBe(10);
    expect(extractFloor('Ｓ101')).toBe(1);
    expect(extractFloor('Ｓ606')).toBe(6);
    expect(extractFloor('科技系TB312教室')).toBe(3);
  });

  it('extracts basement floors', () => {
    expect(extractFloor('汽車工場B101')).toBe(-1);
    expect(extractFloor('美B002陶藝')).toBe(-1);
    expect(extractFloor('理圖002')).toBe(-1);
    expect(extractFloor('綜合館B1小型演講廳')).toBe(-1);
  });

  it('extracts explicit floor descriptions', () => {
    expect(extractFloor('體育館一4F')).toBe(4);
    expect(extractFloor('體育館二3樓')).toBe(3);
    expect(extractFloor('設計系6A教室')).toBe(6);
    expect(extractFloor('國語中心504演講廳')).toBe(5);
  });

  it('formats floors cleanly', () => {
    expect(formatFloor(1)).toBe('1F');
    expect(formatFloor(10)).toBe('10F');
    expect(formatFloor(-1)).toBe('B1');
    expect(formatFloor(null)).toBeNull();
  });
});

describe('campusGis - resolveLocation', () => {
  it('resolves standard classrooms in Heping Campus 1', () => {
    const loc = resolveLocation('和平 誠101');
    expect(loc.campus).toBe('和平校區(一)');
    expect(loc.buildingId).toBe('HP1_CHENG');
    expect(loc.buildingName).toBe('誠大樓');
    expect(loc.buildingCode).toBe('誠');
    expect(loc.floor).toBe(1);
    expect(loc.floorText).toBe('1F');
    expect(loc.coordinates).toEqual({
      lat: 25.024951934886598,
      lng: 121.52800731498967,
      relX: 44.0,
      relY: -172.7,
    });
  });

  it('resolves standard classrooms in Gongguan Campus', () => {
    const loc = resolveLocation('公館 Ｓ101');
    expect(loc.campus).toBe('公館校區');
    expect(loc.buildingId).toBe('GG_S');
    expect(loc.buildingName).toBe('教學研究大樓 S棟');
    expect(loc.floor).toBe(1);
    expect(loc.coordinates).toBeDefined();
  });

  it('resolves special aliases: CS library rooms (理圖) in Gongguan', () => {
    const loc = resolveLocation('公館 理圖002');
    expect(loc.campus).toBe('公館校區');
    expect(loc.buildingId).toBe('GG_SCI_APP');
    expect(loc.buildingName).toBe('應用科學大樓');
    expect(loc.floor).toBe(-1);
    expect(loc.floorText).toBe('B1');
  });

  it('resolves special aliases: Special Education rooms (特) in Boai Building', () => {
    const loc = resolveLocation('和平 特115');
    expect(loc.campus).toBe('和平校區(二)');
    expect(loc.buildingId).toBe('HP2_BOAI');
    expect(loc.buildingName).toBe('博愛大樓');
    expect(loc.floor).toBe(1);
  });

  it('resolves special aliases: Chinese Language Center (國語中心) in Boai Building', () => {
    const loc = resolveLocation('和平 國語中心603');
    expect(loc.campus).toBe('和平校區(二)');
    expect(loc.buildingId).toBe('HP2_BOAI');
    expect(loc.buildingName).toBe('博愛大樓');
    expect(loc.floor).toBe(6);
  });

  it('resolves special aliases: Engineering & Tech College (TA/TB)', () => {
    const ta = resolveLocation('和平 工501(TA501)');
    expect(ta.buildingId).toBe('HP2_TECH');
    expect(ta.buildingName).toBe('科技與工程學院大樓');
    expect(ta.floor).toBe(5);

    const tb = resolveLocation('和平 科技系TB311教室');
    expect(tb.buildingId).toBe('HP2_MECH');
    expect(tb.buildingName).toBe('機械工程大樓');
    expect(tb.floor).toBe(3);
  });

  it('resolves off-campus buildings: Yunhe, Qingtian, Taishun', () => {
    const yunhe = resolveLocation('和平 雲202');
    expect(yunhe.buildingId).toBe('OUT_YUNHE');
    expect(yunhe.buildingName).toBe('雲和教學大樓');
    expect(yunhe.floor).toBe(2);

    const qingtian = resolveLocation('和平 青田405室');
    expect(qingtian.buildingId).toBe('OUT_QINGTIAN');
    expect(qingtian.buildingName).toBe('青田教學街區');
    expect(qingtian.floor).toBe(4);

    const taishun = resolveLocation('和平 泰順街AI所研究室');
    expect(taishun.buildingId).toBe('OUT_TAISHUN');
    expect(taishun.buildingName).toBe('泰順街產學基地');
  });

  it('handles self-arranged and off-campus placeholders', () => {
    const self1 = resolveLocation('和平 教室自排');
    expect(self1.isSelfArranged).toBe(true);
    expect(self1.buildingId).toBeNull();
    expect(self1.coordinates).toBeNull();

    const off = resolveLocation('校外 校外教室');
    expect(off.isOffCampus).toBe(true);
    expect(off.buildingId).toBeNull();
  });
});

describe('campusGis - 100% Coverage of All D1 Courses Locations', () => {
  it('successfully maps all distinct location strings in courses.sql', () => {
    const sqlPath = resolve(__dirname, '../../src/data/sql/courses.sql');
    const content = readFileSync(sqlPath, 'utf8');

    const segmentRegex = /([一二三四五六]\s+[0-9A-D]+(?:-[0-9A-D]+)?\s*[^,')]+)/g;
    const uniqueLocations = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = segmentRegex.exec(content)) !== null) {
      const seg = m[1]!.trim();
      const segM = /^(\S)\s+([0-9A-D]+)(?:-([0-9A-D]+))?\s*(.*)$/.exec(seg);
      if (segM && segM[4] && segM[4].trim()) {
        uniqueLocations.add(segM[4].trim());
      }
    }

    expect(uniqueLocations.size).toBe(314);

    const unmatched: string[] = [];
    for (const loc of uniqueLocations) {
      const resolved = resolveLocation(loc);
      if (resolved.isSelfArranged || resolved.isOffCampus) {
        continue;
      }
      if (!resolved.buildingId || !resolved.coordinates) {
        unmatched.push(loc);
      }
    }

    expect(unmatched).toEqual([]);
  });
});
