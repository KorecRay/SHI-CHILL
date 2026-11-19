import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const csvPath = resolve(__dirname, 'gis/ntnu-campus-gis-guide.csv');
const outJsonPath = resolve(__dirname, '../src/data/campusBuildings.json');

function parseCsv(content) {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Simple CSV parser supporting quotes
  function parseLine(line) {
    const fields = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (c === ',' && !inQuotes) {
        fields.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    fields.push(cur);
    return fields;
  }

  const header = parseLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseLine(lines[i]);
    if (row.length < header.length) continue;
    const obj = {};
    for (let j = 0; j < header.length; j++) {
      obj[header[j].trim()] = (row[j] ?? '').trim();
    }
    rows.push(obj);
  }
  return rows;
}

const csvRaw = readFileSync(csvPath, 'utf8');
const rows = parseCsv(csvRaw);

const buildings = rows.map((r) => ({
  campus: r['校區'],
  buildingId: r['building_id'],
  buildingName: r['地點名稱'],
  buildingCode: r['building_code'],
  prefixes: (r['classroom_prefixes'] || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean),
  aliases: (r['aliases'] || '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean),
  relX: parseFloat(r['相對座標_X_東'] || '0'),
  relY: parseFloat(r['相對座標_Y_北'] || '0'),
  lat: parseFloat(r['緯度_Latitude'] || '0'),
  lng: parseFloat(r['經度_Longitude'] || '0'),
  spaceConfig: r['樓層與空間配置'] || '',
}));

writeFileSync(outJsonPath, JSON.stringify(buildings, null, 2), 'utf8');
console.log(`Compiled ${buildings.length} buildings from CSV -> ${outJsonPath}`);
