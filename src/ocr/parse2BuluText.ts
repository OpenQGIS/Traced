export interface Parsed2BuluMetrics {
  distanceKm?: string;
  elevGainM?: string;
  elevLossM?: string;
  avgSpeedKmh?: string;
  maxSpeedKmh?: string;
  avgPace?: string;
  duration?: string;
  maxEleM?: string;
  minEleM?: string;
  calories?: string;
  steps?: string;
  activityType?: string;
  weather?: string;
  date?: string;
  rawText: string;
}

/**
 * Clean common OCR character confusions in numeric tokens (e.g. O -> 0, l/I -> 1).
 */
function normalizeNumericToken(raw: string): string {
  return raw
    .replace(/[Oo]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/，/g, '.')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
}

type MetricKey =
  | 'distanceKm'
  | 'elevGainM'
  | 'elevLossM'
  | 'avgSpeedKmh'
  | 'maxSpeedKmh'
  | 'avgPace'
  | 'duration'
  | 'maxEleM'
  | 'minEleM'
  | 'calories'
  | 'steps';

const LABEL_MATCHERS: Array<{ key: MetricKey; pattern: RegExp }> = [
  { key: 'distanceKm', pattern: /总里程|总距离|轨迹里程|里程|距离|distance/i },
  { key: 'avgPace', pattern: /平均配速|平均配束|均配|配速|pace/i },
  { key: 'duration', pattern: /运动耗时|运动时间|总耗时|总用时|耗时|用时|duration/i },
  { key: 'calories', pattern: /热量消耗|热量|卡路里|千卡|干卡|kcal|calories/i },
  { key: 'maxSpeedKmh', pattern: /最快速度|最高速度|极速|max\s*speed/i },
  { key: 'avgSpeedKmh', pattern: /全程均速|平均速度|移动均速|均速|avg\.?\s*speed/i },
  { key: 'elevGainM', pattern: /累计爬升|累计疏升|总爬升|爬升|疏升|上升|elev\.?\s*gain/i },
  { key: 'elevLossM', pattern: /累计下降|总下降|下降|elev\.?\s*loss/i },
  { key: 'maxEleM', pattern: /最高海拔|最大海拔|max\s*elev/i },
  { key: 'minEleM', pattern: /最低海拔|最小海拔|min\s*elev/i },
  { key: 'steps', pattern: /步数|steps/i },
];

/**
 * Extract value tokens (HH:MM:SS, MM'SS", or decimals/integers) from a line.
 */
function extractValueTokens(line: string): string[] {
  const re =
    /\d{1,2}\s*[:：]\s*\d{2}\s*[:：]\s*\d{2}|\d{1,2}\s*['’′]\s*\d{2}\s*(?:["”″]|'')?|[0-9]+(?:\.[0-9]+)?/g;
  const matches = line.match(re) ?? [];
  return matches.map((m) =>
    m
      .replace(/：/g, ':')
      .replace(/[’′]/g, "'")
      .replace(/[”″]|''/g, '"')
      .replace(/\s+/g, '')
  );
}

/**
 * Identify ordered metric labels present in a single label row (e.g. "距离(km)  运动时间  均速(km/h)").
 */
function extractLabelKeysInOrder(line: string): MetricKey[] {
  const hits: Array<{ index: number; key: MetricKey }> = [];
  for (const { key, pattern } of LABEL_MATCHERS) {
    const m = line.match(pattern);
    if (m && typeof m.index === 'number') {
      hits.push({ index: m.index, key });
    }
  }
  hits.sort((a, b) => a.index - b.index);
  // Deduplicate overlapping matches at nearly same index
  const unique: MetricKey[] = [];
  let lastIdx = -999;
  for (const h of hits) {
    if (h.index - lastIdx >= 2 && !unique.includes(h.key)) {
      unique.push(h.key);
      lastIdx = h.index;
    }
  }
  return unique;
}

/**
 * Universal outdoor activity screenshot parser supporting 2Bulu (两步路), Xingzhe (行者),
 * Fooooot (六只脚), Keep, Strava, etc.
 * Combines 3-column row-to-row grid alignment + proximity regex fallback.
 */
export function parse2BuluText(rawText: string): Parsed2BuluMetrics {
  // Collapse Tesseract's inter-character spaces inside Chinese phrases (e.g. "运动 耗 时" -> "运动耗时")
  const cjkTight = rawText
    .replace(/\r/g, '\n')
    .replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, '$1')
    .replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, '$1')
    .replace(/[ \t]*([()（）/])[ \t]*/g, '$1');

  const cleaned = cjkTight
    .replace(/：/g, ':')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/千米\/小时|公里\/小时|千米\/时|公里\/时|km\/时/gi, 'km/h')
    .replace(/千米|公里/g, 'km')
    .replace(/干卡/g, '千卡')
    .replace(/米/g, 'm');

  const result: Parsed2BuluMetrics = { rawText };
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // PASS 1: Pairwise row-to-row 2/3-column grid alignment (critical for 两步路 & 行者!)
  for (let i = 0; i < lines.length - 1; i++) {
    const valLine = lines[i];
    const lblLine = lines[i + 1];

    const lblKeys = extractLabelKeysInOrder(lblLine);
    if (lblKeys.length >= 2) {
      const valTokens = extractValueTokens(valLine);
      if (valTokens.length >= lblKeys.length) {
        for (let k = 0; k < lblKeys.length; k++) {
          const key = lblKeys[k];
          if (!result[key]) {
            result[key] = valTokens[k];
          }
        }
      }
    }
  }

  // PASS 1.5: Language-agnostic 3-column signature fallback for Xingzhe / Strava cards
  // Pattern: "<distance>  <HH:MM:SS>  <avgSpeed>" where distance / hours ≈ avgSpeed
  if (!result.distanceKm || !result.avgSpeedKmh) {
    for (const line of lines) {
      const m = line.match(
        /(\d+(?:\.\d{1,2})?)\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d+(?:\.\d{1,2})?)/
      );
      if (m) {
        const dist = parseFloat(m[1]);
        const hours = parseInt(m[2], 10) + parseInt(m[3], 10) / 60 + parseInt(m[4], 10) / 3600;
        const spd = parseFloat(m[5]);
        if (hours > 0 && dist > 0 && spd > 0) {
          const expectedSpd = dist / hours;
          if (Math.abs(expectedSpd - spd) / Math.max(expectedSpd, spd) < 0.25) {
            if (!result.distanceKm) result.distanceKm = m[1];
            if (!result.duration) {
              result.duration = `${m[2].padStart(2, '0')}:${m[3]}:${m[4]}`;
            }
            if (!result.avgSpeedKmh) result.avgSpeedKmh = m[5];
            break;
          }
        }
      }
    }
  }

  // PASS 2: Proximity fallback for single-column or header metrics (e.g. "5.52 km")
  const matchMetric = (labels: string[], unitPattern: string): string | undefined => {
    const labelGroup = labels.join('|');
    const numPat = `([0-9OoIl]+(?:[.,][0-9OoIl]+)?)`;
    const reAfter = new RegExp(
      `(?:${labelGroup})[^0-9\\n]{0,10}\\n?\\s*${numPat}\\s*(?:${unitPattern})?`,
      'i'
    );
    const mAfter = cleaned.match(reAfter);
    if (mAfter?.[1]) return normalizeNumericToken(mAfter[1]);

    const reBefore = new RegExp(
      `${numPat}\\s*(?:${unitPattern})?\\s*\\n?\\s*(?:${labelGroup})`,
      'i'
    );
    const mBefore = cleaned.match(reBefore);
    if (mBefore?.[1]) return normalizeNumericToken(mBefore[1]);
    return undefined;
  };

  if (!result.distanceKm) {
    result.distanceKm =
      cleaned.match(/([0-9]+(?:\.[0-9]{1,2})?)\s*km(?!\s*\/)/i)?.[1] ??
      matchMetric(['总里程', '总距离', '里程', '距离', 'Distance'], 'km');
  }
  if (!result.elevGainM) {
    result.elevGainM = matchMetric(['累计爬升', '总爬升', '爬升', '上升', 'Elev\\.?\\s*Gain'], 'm');
  }
  if (!result.elevLossM) {
    result.elevLossM = matchMetric(['累计下降', '总下降', '下降', 'Elev\\.?\\s*Loss'], 'm');
  }
  if (!result.avgSpeedKmh) {
    result.avgSpeedKmh =
      matchMetric(['全程均速', '平均速度', '均速', '移动均速', 'Avg\\.?\\s*Speed'], 'km\\/h|kmh') ??
      cleaned.match(/([0-9]+(?:\.[0-9]{1,2})?)\s*km\s*\/\s*h/i)?.[1];
  }
  if (!result.duration) {
    const hms = cleaned.match(/(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})/);
    if (hms) {
      result.duration = `${hms[1].padStart(2, '0')}:${hms[2]}:${hms[3]}`;
    } else {
      const cnDur = cleaned.match(/(\d{1,2})\s*(?:小时|时|h)\s*(\d{1,2})\s*(?:分钟|分|m)/i);
      if (cnDur) result.duration = `${cnDur[1].padStart(2, '0')}:${cnDur[2].padStart(2, '0')}:00`;
    }
  }
  if (!result.avgPace) {
    const pace = cleaned.match(/(\d{1,2}\s*['’′]\s*\d{2}\s*(?:["”″]|'')?)/);
    if (pace) {
      result.avgPace = pace[1].replace(/[’′]/g, "'").replace(/[”″]|''/g, '"').replace(/\s+/g, '');
    }
  }
  if (!result.maxEleM) {
    result.maxEleM = matchMetric(['最高海拔', '最大海拔', 'Max\\s*Elev'], 'm');
  }
  if (!result.minEleM) {
    result.minEleM = matchMetric(['最低海拔', '最小海拔', 'Min\\s*Elev'], 'm');
  }
  if (!result.calories) {
    result.calories = matchMetric(['热量消耗', '热量', '千卡', 'kcal'], 'kcal|千卡');
  }
  if (!result.steps) {
    result.steps = matchMetric(['步数', 'Steps'], '');
  }

  // Activity type (徒步 / 骑行 / 跑步 / 越野跑 / 登山 / 健走)
  const actMatch = cleaned.match(/(越野跑|徒步|骑行|跑步|登山|健走|滑雪|Hiking|Cycling|Running)/i);
  if (actMatch) result.activityType = actMatch[1];

  // Date (2026.08.08 or 2024-10-27)
  const dateMatch = cleaned.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (dateMatch) {
    result.date = `${dateMatch[1]}.${dateMatch[2].padStart(2, '0')}.${dateMatch[3].padStart(2, '0')}`;
  }

  // Weather (e.g. 30°C 60%)
  const tempMatch = cleaned.match(/(-?\d{1,2})\s*°\s*C/i);
  const humMatch = cleaned.match(/(\d{2,3})\s*%/);
  if (tempMatch || humMatch) {
    result.weather = [tempMatch ? `${tempMatch[1]}°C` : '', humMatch ? `${humMatch[1]}%` : '']
      .filter(Boolean)
      .join(' · ');
  }

  return result;
}
