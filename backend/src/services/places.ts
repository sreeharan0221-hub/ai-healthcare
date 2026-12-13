export type FacilityCategory = 'hospital' | 'pharmacy' | 'blood_bank';

export interface NearbyFacility {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  distance: string;
  phone: string;
  openingHours?: string;
  emergency?: string;
  category: FacilityCategory;
  provider: string;
}

export interface SearchFacilitiesParams {
  lat?: number;
  lng?: number;
  city?: string;
  category?: FacilityCategory;
  specialty?: string;
  limit?: number;
}

export interface SearchFacilitiesResult {
  facilities: NearbyFacility[];
  center: { lat: number; lng: number } | null;
  city: string;
  provider: string;
}

const OSM_USER_AGENT = 'HealthGuardAI/1.0 (https://localhost:3001)';

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function categorySearchTerm(category: FacilityCategory, specialty?: string): string {
  if (category === 'pharmacy') return 'pharmacy';
  if (category === 'blood_bank') return 'blood bank';
  if (specialty && !['general physician', 'general'].includes(specialty.toLowerCase())) {
    // Include hospital search alongside specialty keywords when helpful, fallback handled by caller
    return 'hospital';
  }
  return 'hospital';
}

async function geocodeCity(
  city: string,
  googleApiKey: string
): Promise<{ lat: number; lng: number; resolvedCity: string } | null> {
  if (googleApiKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(city)}&key=${googleApiKey}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (res.ok) {
        const data = (await res.json()) as {
          status?: string;
          results?: Array<{ geometry?: { location?: { lat: number; lng: number } }; formatted_address?: string }>;
        };
        const loc = data.results?.[0]?.geometry?.location;
        if (data.status === 'OK' && loc) {
          return { lat: loc.lat, lng: loc.lng, resolvedCity: city };
        }
      }
    } catch {
      // Fall through to Nominatim
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=jsonv2&addressdetails=1&limit=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as Array<{
        lat?: string;
        lon?: string;
        name?: string;
        address?: { city?: string; town?: string; state_district?: string };
      }>;
      const first = data[0];
      if (first?.lat && first?.lon) {
        return {
          lat: Number(first.lat),
          lng: Number(first.lon),
          resolvedCity:
            first.address?.city || first.address?.town || first.name || city,
        };
      }
    }
  } catch {
    // Ignore geocode failure
  }

  return null;
}

async function fetchGooglePlaces(
  lat: number,
  lng: number,
  category: FacilityCategory,
  limit: number,
  apiKey: string,
  cityLabel: string,
  specialty?: string
): Promise<NearbyFacility[] | null> {
  if (!apiKey) return null;
  try {
    const type = category === 'pharmacy' ? 'pharmacy' : 'hospital';
    const keyword =
      category === 'blood_bank'
        ? 'blood bank'
        : specialty && category === 'hospital'
          ? specialty
          : '';
    const params = new URLSearchParams({
      location: `${lat},${lng}`,
      radius: '10000',
      type,
      key: apiKey,
    });
    if (keyword) params.set('keyword', keyword);

    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/nearbysearch/json?${params.toString()}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: string;
      results?: Array<{
        place_id?: string;
        name?: string;
        vicinity?: string;
        geometry?: { location?: { lat: number; lng: number } };
        opening_hours?: { open_now?: boolean };
      }>;
    };
    if (data.status !== 'OK' || !Array.isArray(data.results)) return null;

    return data.results.slice(0, limit).map((item, idx) => {
      const fLat = item.geometry?.location?.lat ?? lat;
      const fLng = item.geometry?.location?.lng ?? lng;
      const dist = haversineKm(lat, lng, fLat, fLng);
      return {
        id: item.place_id || `gp-${idx}`,
        name: item.name || 'Medical Facility',
        address: item.vicinity || cityLabel,
        city: cityLabel,
        lat: fLat,
        lng: fLng,
        distanceKm: dist,
        distance: `${dist.toFixed(1)} km`,
        phone: 'Check Google Maps',
        openingHours:
          item.opening_hours?.open_now === true
            ? 'Open now'
            : item.opening_hours?.open_now === false
              ? 'Closed'
              : undefined,
        category,
        provider: 'Google Places API',
      };
    });
  } catch {
    return null;
  }
}

interface NominatimItem {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    suburb?: string;
    road?: string;
    state?: string;
  };
  extratags?: {
    phone?: string;
    'contact:phone'?: string;
    opening_hours?: string;
    emergency?: string;
  };
}

async function fetchNominatimPlaces(
  lat: number,
  lng: number,
  category: FacilityCategory,
  limit: number,
  cityLabel: string,
  delta = 0.12
): Promise<NearbyFacility[]> {
  const term = categorySearchTerm(category);
  const viewbox = `${lng - delta},${lat + delta},${lng + delta},${lat - delta}`;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    term
  )}&format=jsonv2&addressdetails=1&extratags=1&limit=${Math.min(limit * 3, 30)}&viewbox=${viewbox}&bounded=1`;

  const res = await fetch(url, {
    headers: { 'User-Agent': OSM_USER_AGENT },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return [];

  const rows = (await res.json()) as NominatimItem[];
  const genericNames = new Set(['hospital', 'clinic', 'pharmacy', 'blood bank', 'medical', 'medicals']);
  const seen = new Set<string>();

  const namedFacilities: NearbyFacility[] = [];
  const genericFacilities: NearbyFacility[] = [];
  for (const row of rows) {
    const fLat = Number(row.lat);
    const fLng = Number(row.lon);
    if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

    const rawName = (row.name || '').trim();
    const isGeneric = !rawName || genericNames.has(rawName.toLowerCase());
    const areaHint = row.address?.road || row.address?.suburb || row.address?.city || '';
    const name = !isGeneric
      ? rawName
      : areaHint
        ? `${rawName || term} (${areaHint})`
        : row.display_name?.split(',')[0]?.trim() || term;
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());

    const dist = haversineKm(lat, lng, fLat, fLng);
    const phone =
      row.extratags?.phone || row.extratags?.['contact:phone'] || 'Phone not listed';
    const resolvedCity =
      row.address?.city || row.address?.town || row.address?.village || cityLabel || '';

    const facility: NearbyFacility = {
      id: `${row.osm_type || 'osm'}-${row.osm_id || row.place_id || namedFacilities.length + genericFacilities.length}`,
      name,
      address: row.display_name || [row.address?.road, row.address?.suburb, resolvedCity].filter(Boolean).join(', '),
      city: resolvedCity,
      lat: fLat,
      lng: fLng,
      distanceKm: dist,
      distance: `${dist.toFixed(1)} km`,
      phone,
      openingHours: row.extratags?.opening_hours,
      emergency: row.extratags?.emergency,
      category,
      provider: 'OpenStreetMap Nominatim',
    };
    if (isGeneric) {
      genericFacilities.push(facility);
    } else {
      namedFacilities.push(facility);
    }
  }

  const combined = namedFacilities.length >= limit ? namedFacilities : [...namedFacilities, ...genericFacilities];
  return combined.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999)).slice(0, limit);
}

async function fetchPhotonPlaces(
  lat: number,
  lng: number,
  category: FacilityCategory,
  limit: number,
  cityLabel: string
): Promise<NearbyFacility[]> {
  try {
    const term = categorySearchTerm(category);
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(term)}&lat=${lat}&lon=${lng}&limit=${limit}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': OSM_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          osm_value?: string;
          name?: string;
          street?: string;
          city?: string;
          state?: string;
        };
      }>;
    };

    const items: NearbyFacility[] = [];
    for (const feat of data.features || []) {
      const props = feat.properties || {};
      const coords = feat.geometry?.coordinates;
      if (!coords || props.osm_value === 'construction' || !props.name) continue;
      const [fLng, fLat] = coords;
      const dist = haversineKm(lat, lng, fLat, fLng);
      items.push({
        id: `photon-${props.osm_id || items.length}`,
        name: props.name,
        address: [props.street, props.city || cityLabel, props.state].filter(Boolean).join(', '),
        city: props.city || cityLabel,
        lat: fLat,
        lng: fLng,
        distanceKm: dist,
        distance: `${dist.toFixed(1)} km`,
        phone: 'Phone not listed',
        category,
        provider: 'Photon OpenStreetMap',
      });
    }
    return items.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999)).slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Searches real nearby hospitals, pharmacies, or blood banks using Google Places (when configured)
 * or OpenStreetMap Nominatim / Photon APIs.
 */
export async function searchNearbyFacilities(
  params: SearchFacilitiesParams
): Promise<SearchFacilitiesResult> {
  const category: FacilityCategory = params.category || 'hospital';
  const limit = Math.min(Math.max(params.limit || 8, 1), 20);
  const googleApiKey =
    process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

  let lat = typeof params.lat === 'number' && Number.isFinite(params.lat) ? params.lat : undefined;
  let lng = typeof params.lng === 'number' && Number.isFinite(params.lng) ? params.lng : undefined;
  let city = (params.city || '').trim();

  if ((lat === undefined || lng === undefined) && city) {
    const geo = await geocodeCity(city, googleApiKey);
    if (geo) {
      lat = geo.lat;
      lng = geo.lng;
      city = geo.resolvedCity;
    }
  }

  if (lat === undefined || lng === undefined) {
    return { facilities: [], center: null, city, provider: 'none' };
  }

  // 1. Try Google Places if key configured
  const googleResults = await fetchGooglePlaces(
    lat,
    lng,
    category,
    limit,
    googleApiKey,
    city,
    params.specialty
  );
  if (googleResults && googleResults.length > 0) {
    return {
      facilities: googleResults,
      center: { lat, lng },
      city: city || googleResults[0]?.city || '',
      provider: 'Google Places API',
    };
  }

  // 2. OpenStreetMap Nominatim bounded search (12km, widen to ~25km if needed)
  let osmResults = await fetchNominatimPlaces(lat, lng, category, limit, city, 0.12);
  if (osmResults.length < 2) {
    osmResults = await fetchNominatimPlaces(lat, lng, category, limit, city, 0.25);
  }
  if (osmResults.length > 0) {
    return {
      facilities: osmResults,
      center: { lat, lng },
      city: city || osmResults[0]?.city || '',
      provider: 'OpenStreetMap Nominatim',
    };
  }

  // 3. Photon fallback
  const photonResults = await fetchPhotonPlaces(lat, lng, category, limit, city);
  return {
    facilities: photonResults,
    center: { lat, lng },
    city: city || photonResults[0]?.city || '',
    provider: photonResults.length > 0 ? 'Photon OpenStreetMap' : 'none',
  };
}
