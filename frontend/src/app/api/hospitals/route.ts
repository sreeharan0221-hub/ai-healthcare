import { NextResponse } from 'next/server';
import { FacilityCategory, searchNearbyFacilities } from '@/backend/services/places';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');
    const city = searchParams.get('city') || '';
    const specialty = searchParams.get('specialty') || '';
    const rawCat = searchParams.get('category') || 'hospital';
    const category: FacilityCategory =
      rawCat === 'pharmacy' || rawCat === 'blood_bank' ? rawCat : 'hospital';
    const limitParam = Number(searchParams.get('limit') || '10');

    const lat = latParam !== null && latParam !== '' ? Number(latParam) : undefined;
    const lng = lngParam !== null && lngParam !== '' ? Number(lngParam) : undefined;

    if ((lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) && !city.trim()) {
      return NextResponse.json(
        { error: 'Either lat/lng coordinates or a city name is required.' },
        { status: 400 }
      );
    }

    const result = await searchNearbyFacilities({
      lat,
      lng,
      city,
      category,
      specialty,
      limit: Number.isFinite(limitParam) ? limitParam : 10,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error('Error in GET /api/hospitals:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Failed to query nearby facilities: ${message}` },
      { status: 500 }
    );
  }
}
