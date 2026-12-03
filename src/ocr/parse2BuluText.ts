export interface Parsed2BuluMetrics {
  distanceKm?: string;
  elevGainM?: string;
  elevLossM?: string;
  avgSpeedKmh?: string;
  duration?: string;
  maxEleM?: string;
  minEleM?: string;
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

/**
 * Parse OCR text from a 2Bulu (两步路) outdoor activity summary screenshot.
 * Supports both label-before-value ("累计爬升 865m") and value-before-label ("865m 累计爬升") layouts.
 */
export function parse2BuluText(rawText: string): Parsed2BuluMetrics {
  const cleaned = rawText
    .replace(/\r/g, '\n')
    .replace(/：/g, ':')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/千米|公里/g, 'km')
    .replace(/千米\/时|公里\/时|km\/时/gi, 'km/h')
    .replace(/米/g, 'm');

  const result: Parsed2BuluMetrics = { rawText };

  // Helper: match either "label ... number" or "number ... label" within short window
  const matchMetric = (labels: string[], unitPattern: string): string | undefined => {
    const labelGroup = labels.join('|');
    const numPat = `([0-9OoIl]+(?:[.,][0-9OoIl]+)?)`;

    // Pattern A: Label followed by number (possibly across newline)
    const reAfter = new RegExp(`(?:${labelGroup})[^0-9\\n]{0,10}\\n?\\s*${numPat}\\s*(?:${unitPattern})?`, 'i');
    const mAfter = cleaned.match(reAfter);
    if (mAfter?.[1]) return normalizeNumericToken(mAfter[1]);

    // Pattern B: Number + optional unit followed by label (very common in 2Bulu grid cards)
    const reBefore = new RegExp(`${numPat}\\s*(?:${unitPattern})?\\s*\\n?\\s*(?:${labelGroup})`, 'i');
    const mBefore = cleaned.match(reBefore);
    if (mBefore?.[1]) return normalizeNumericToken(mBefore[1]);

    return undefined;
  };

  // 1. Total Distance (km)
  result.distanceKm =
    matchMetric(['总里程', '总距离', '里程', '距离', '轨迹里程', 'Distance'], 'km') ??
    (() => {
      const m = cleaned.match(/([0-9]+(?:\.[0-9]{1,2})?)\s*km(?!\s*\/)/i);
      return m?.[1];
    })();

  // 2. Elevation Gain (m)
  result.elevGainM = matchMetric(['累计爬升', '总爬升', '爬升', '上升', 'Elev\\.?\\s*Gain'], 'm');

  // 3. Elevation Loss (m)
  result.elevLossM = matchMetric(['累计下降', '总下降', '下降', 'Elev\\.?\\s*Loss'], 'm');

  // 4. Average Speed (km/h)
  result.avgSpeedKmh =
    matchMetric(['平均速度', '均速', '移动均速', '速度', 'Avg\\.?\\s*Speed'], 'km\\/h|kmh') ??
    (() => {
      const m = cleaned.match(/([0-9]+(?:\.[0-9]{1,2})?)\s*km\s*\/\s*h/i);
      return m?.[1];
    })();

  // 5. Duration (HH:MM:SS or X小时Y分)
  const hmsMatch = cleaned.match(/(\d{1,2})\s*[:：]\s*(\d{2})\s*[:：]\s*(\d{2})/);
  if (hmsMatch) {
    result.duration = `${hmsMatch[1].padStart(2, '0')}:${hmsMatch[2]}:${hmsMatch[3]}`;
  } else {
    const cnDur = cleaned.match(/(\d{1,2})\s*(?:小时|时|h)\s*(\d{1,2})\s*(?:分钟|分|m)/i);
    if (cnDur) {
      result.duration = `${cnDur[1].padStart(2, '0')}:${cnDur[2].padStart(2, '0')}:00`;
    }
  }

  // 6. Max & Min Elevation (m)
  result.maxEleM = matchMetric(['最高海拔', '最大海拔', '最高', 'Max\\s*Elev'], 'm');
  result.minEleM = matchMetric(['最低海拔', '最小海拔', '最低', 'Min\\s*Elev'], 'm');

  // 7. Date (YYYY-MM-DD or YYYY/MM/DD)
  const dateMatch = cleaned.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (dateMatch) {
    result.date = `${dateMatch[1]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[3].padStart(2, '0')}`;
  }

  return result;
}
