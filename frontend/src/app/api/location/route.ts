import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  let lat: number | null = null;
  let lng: number | null = null;

  try {
    const body = await req.json().catch(() => ({ lat: null, lng: null }));
    lat = body.lat;
    lng = body.lng;

    const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

    // If API key is present, try Google Maps Services
    if (apiKey) {
      // 1. Reverse geocoding if lat/lng are provided
      if (typeof lat === 'number' && typeof lng === 'number') {
        try {
          const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${apiKey}`;
          const geocodeRes = await fetch(geocodeUrl).then(r => r.json());

          if (geocodeRes.status === 'OK' && geocodeRes.results.length > 0) {
            const address = geocodeRes.results[0].formatted_address;
            let city = '';
            for (const component of geocodeRes.results[0].address_components) {
              if (component.types.includes('locality')) {
                city = component.long_name;
                break;
              } else if (component.types.includes('administrative_area_level_2') && !city) {
                city = component.long_name;
              }
            }
            return NextResponse.json({
              lat,
              lng,
              city: city || 'Detected City',
              address,
              provider: 'Google Maps Geocoding'
            });
          } else {
            console.warn(`Google Maps Geocoding API returned non-OK status: ${geocodeRes.status}. Full response: ${JSON.stringify(geocodeRes)}. Falling back to simulated geocode.`);
          }
        } catch (e) {
          console.warn('Error fetching Google Geocoding API:', e);
        }
      } else {
        // 2. Geolocation if no coordinates are provided
        try {
          const geolocateUrl = `https://www.googleapis.com/geolocation/v1/geolocate?key=${apiKey}`;
          const geolocateRes = await fetch(geolocateUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ considerIp: true })
          }).then(r => r.json());

          if (geolocateRes.location) {
            const detectedLat = geolocateRes.location.lat;
            const detectedLng = geolocateRes.location.lng;

            // Try reverse geocoding resolved coordinates
            try {
              const geocodeUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${detectedLat},${detectedLng}&key=${apiKey}`;
              const geocodeRes = await fetch(geocodeUrl).then(r => r.json());

              let address = `${detectedLat.toFixed(4)}, ${detectedLng.toFixed(4)}`;
              let city = '';

              if (geocodeRes.status === 'OK' && geocodeRes.results.length > 0) {
                address = geocodeRes.results[0].formatted_address;
                for (const component of geocodeRes.results[0].address_components) {
                  if (component.types.includes('locality')) {
                    city = component.long_name;
                    break;
                  } else if (component.types.includes('administrative_area_level_2') && !city) {
                    city = component.long_name;
                  }
                }
              }

              return NextResponse.json({
                lat: detectedLat,
                lng: detectedLng,
                city: city || 'Detected City',
                address,
                provider: 'Google Maps Geolocation & Geocoding'
              });
            } catch (e) {
              return NextResponse.json({
                lat: detectedLat,
                lng: detectedLng,
                city: 'Detected City',
                address: `GPS Location [${detectedLat.toFixed(5)}, ${detectedLng.toFixed(5)}]`,
                provider: 'Google Maps Geolocation Only'
              });
            }
          } else {
            console.warn(`Google Geolocation API failed: ${JSON.stringify(geolocateRes)}`);
          }
        } catch (e) {
          console.warn('Error fetching Google Geolocation API:', e);
        }
      }
    }

    // --- FALLBACK LAYER (Runs if API Key is missing, fails, or is restricted/unbilled) ---
    console.log('Location API using fallback resolution system...');

    if (typeof lat === 'number' && typeof lng === 'number') {
      // Browser Geolocation was successful, try to reverse geocode using free OpenStreetMap Nominatim
      try {
        const osmUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`;
        const osmRes = await fetch(osmUrl, {
          headers: { 'User-Agent': 'HealthTwin-Guardian-AI/1.0' }
        }).then(r => r.json());

        if (osmRes && osmRes.display_name) {
          const address = osmRes.display_name;
          const addressComp = osmRes.address || {};
          const city = addressComp.city || addressComp.town || addressComp.village || addressComp.county || 'Detected City';
          return NextResponse.json({
            lat,
            lng,
            city,
            address,
            provider: 'OpenStreetMap Nominatim (Fallback Geocode)'
          });
        }
      } catch (osmErr) {
        console.warn('OpenStreetMap geocoding failed:', osmErr);
      }

      // If OSM geocoding failed, return coordinates with a generic address label
      return NextResponse.json({
        lat,
        lng,
        city: 'Detected Location',
        address: `GPS Coordinates [${lat.toFixed(5)}, ${lng.toFixed(5)}]`,
        provider: 'Browser Geolocation (Fallback Coords Only)'
      });
    }

    // Geolocation requested, but browser GPS failed. Try IP geolocation fallbacks.
    try {
      const ipWhoRes = await fetch('https://ipwho.is/').then(r => r.json());
      if (ipWhoRes && ipWhoRes.success !== false && typeof ipWhoRes.latitude === 'number' && typeof ipWhoRes.longitude === 'number') {
        return NextResponse.json({
          lat: ipWhoRes.latitude,
          lng: ipWhoRes.longitude,
          city: ipWhoRes.city || 'Detected City',
          address: [ipWhoRes.city, ipWhoRes.region, ipWhoRes.country].filter(Boolean).join(', '),
          provider: 'IP Geolocation (ipwho.is)'
        });
      }
    } catch (e) {
      console.warn('ipwho.is lookup failed:', e);
    }

    try {
      const ipRes = await fetch('https://ipapi.co/json/', {
        headers: { 'User-Agent': 'HealthTwin-Guardian-AI/1.0' }
      }).then(r => r.json());
      if (ipRes && typeof ipRes.latitude === 'number' && typeof ipRes.longitude === 'number') {
        return NextResponse.json({
          lat: ipRes.latitude,
          lng: ipRes.longitude,
          city: ipRes.city || 'Detected City',
          address: [ipRes.city, ipRes.region, ipRes.country_name].filter(Boolean).join(', '),
          provider: 'IP Geolocation (ipapi.co)'
        });
      }
    } catch (e) {
      console.warn('ipapi.co lookup failed:', e);
    }

    return NextResponse.json(
      { error: 'Unable to detect your location via GPS or IP geolocation.' },
      { status: 503 }
    );

  } catch (error: unknown) {
    console.error('Failure in location API route:', error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: `Location lookup failed: ${message}` },
      { status: 500 }
    );
  }
}
