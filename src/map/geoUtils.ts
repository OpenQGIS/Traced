import exifr from 'exifr';

export interface GeocodeResult {
  displayName: string;
  shortName: string;
  subtitle: string;
  lng: number;
  lat: number;
}

export interface ExifExtractResult {
  gps?: { lng: number; lat: number };
  takenAt?: string;
}

/**
 * Extract GPS coordinates & date from a photo File using exifr.
 */
export async function extractPhotoExif(file: File): Promise<ExifExtractResult> {
  try {
    const gps = await exifr.gps(file);
    let takenAt: string | undefined;
    try {
      const meta = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
      const dt = meta?.DateTimeOriginal ?? meta?.CreateDate;
      if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
        takenAt = dt.toISOString().slice(0, 10);
      }
    } catch {
      // Optional metadata
    }
    if (
      gps &&
      typeof gps.longitude === 'number' &&
      typeof gps.latitude === 'number' &&
      !Number.isNaN(gps.longitude) &&
      !Number.isNaN(gps.latitude)
    ) {
      return {
        gps: { lng: gps.longitude, lat: gps.latitude },
        takenAt,
      };
    }
    return { takenAt };
  } catch {
    return {};
  }
}

/**
 * Forward geocode a place name using OpenStreetMap Nominatim (free, zero API key).
 */
export async function searchPlace(query: string): Promise<GeocodeResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=zh-CN,en&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    display_name: string;
    name?: string;
    lon: string;
    lat: string;
  }>;
  return data.map((item) => {
    const parts = item.display_name.split(',').map((s) => s.trim());
    return {
      displayName: item.display_name,
      shortName: item.name || parts[0] || q,
      subtitle: parts.slice(1, 3).join(' · '),
      lng: parseFloat(item.lon),
      lat: parseFloat(item.lat),
    };
  });
}

/**
 * Reverse geocode coordinates to suggest poster title & subtitle.
 * Uses BigDataCloud free client-side CDN first (fast & reliable on Chinese mobile networks, zero API key),
 * falling back to OpenStreetMap Nominatim.
 */
export async function reverseGeocode(lng: number, lat: number): Promise<GeocodeResult | null> {
  // 1. Try BigDataCloud free client-side reverse geocode (CORS-friendly, fast CDN, Chinese locality support)
  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=zh-Hans`;
    const res = await fetch(bdcUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      // Prioritize finer county/district/town locality as main poster title,
      // with prefecture-level city & province as subtitle (better for travel photography).
      const primary = data.locality || data.city || data.principalSubdivision || '';
      const subParts = [
        data.city && data.city !== primary ? data.city : '',
        data.principalSubdivision && data.principalSubdivision !== primary
          ? data.principalSubdivision
          : '',
        data.countryName && data.countryName !== primary ? data.countryName : '',
      ].filter(Boolean);
      if (primary) {
        return {
          displayName: [primary, ...subParts].join(' · '),
          shortName: primary,
          subtitle: subParts.slice(0, 2).join(' · '),
          lng,
          lat,
        };
      }
    }
  } catch {
    // Fall through to Nominatim
  }

  // 2. Fallback to OpenStreetMap Nominatim
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=12&accept-language=zh-CN,en&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        state?: string;
        country?: string;
        suburb?: string;
        natural?: string;
      };
    };
    const addr = data.address ?? {};
    const primary =
      addr.natural ||
      addr.town ||
      addr.village ||
      addr.county ||
      addr.suburb ||
      addr.city ||
      addr.state ||
      '';
    if (!primary) return null;
    const sub = [addr.city, addr.state, addr.country]
      .filter((v): v is string => Boolean(v) && v !== primary)
      .slice(0, 2)
      .join(' · ');
    return {
      displayName: data.display_name || primary,
      shortName: primary,
      subtitle: sub,
      lng,
      lat,
    };
  } catch {
    return null;
  }
}

/**
 * Compute real cartographic scale bar width (px) and rounded distance label
 * from Web Mercator latitude & zoom level.
 */
export function computeScaleBar(
  lat: number,
  zoom: number,
  maxWidthPx = 110
): { widthPx: number; label: string; meters: number } {
  const earthCircumference = 40075016.686;
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const metersPerPixel =
    (earthCircumference * Math.cos((clampedLat * Math.PI) / 180)) / (512 * Math.pow(2, zoom));

  const maxMeters = metersPerPixel * maxWidthPx;
  const niceSteps = [
    10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000,
  ];
  let chosen = niceSteps[0];
  for (const step of niceSteps) {
    if (step <= maxMeters) {
      chosen = step;
    } else {
      break;
    }
  }
  const widthPx = Math.max(28, Math.round(chosen / metersPerPixel));
  const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
  return { widthPx, label, meters: chosen };
}

/**
 * Haversine distance in meters between two WGS84 points.
 */
export function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
