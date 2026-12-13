/**
 * Google Places (New) lookups, behind the server-only key. Shared by the
 * apps' /api/maps routes and the admin dashboard, which has no client JWT to
 * present and so can't use those.
 *
 * Google bills the suggestions for one search plus the place finally chosen as
 * a single session, so callers pass the same `session` token to both calls.
 */

/** A place the caller can offer as a suggestion; it has no coordinates yet. */
export interface PlaceSuggestion {
  placeId: string;
  name: string;
  details: string | null;
}

/** A chosen place, with the coordinates a booking needs. */
export interface PlaceLocation {
  placeId: string;
  address: string | null;
  lat: number;
  lng: number;
}

/** Carries the HTTP status a route should answer with, so callers stay thin. */
export type PlacesResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string };

// Server-only Google key, restricted to Routes API, Places API (New) and
// Geocoding API. The apps and the dashboard never see it.
export function googleKey(): string | undefined {
  return process.env.GOOGLE_MAPS_SERVER_KEY || undefined;
}

/** Google errors come back as { error: { message } }; log without the key. */
export function googleError(body: any): string {
  return body?.error?.message ?? body?.error_message ?? body?.status ?? 'unknown error';
}

/** Suggestions for what the user has typed so far. Fewer than 2 characters is not a search. */
export async function searchPlaces(
  query: string,
  session?: string
): Promise<PlacesResult<PlaceSuggestion[]>> {
  const q = query.trim();
  if (q.length < 2) return { ok: true, value: [] };

  const apiKey = googleKey();
  if (!apiKey) return { ok: false, status: 503, error: 'Address search not configured' };

  try {
    const googleRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat',
      },
      body: JSON.stringify({
        input: q,
        includedRegionCodes: ['ng'],
        languageCode: 'en',
        ...(session ? { sessionToken: session } : {}),
      }),
    });
    const body: any = await googleRes.json();

    if (!googleRes.ok) {
      console.error('Google autocomplete failed:', googleRes.status, googleError(body));
      return { ok: false, status: 502, error: 'Address search failed' };
    }

    const suggestions: PlaceSuggestion[] = (body?.suggestions ?? [])
      .map((s: any) => s.placePrediction)
      .filter((p: any) => p?.placeId && p?.structuredFormat?.mainText?.text)
      .map((p: any) => ({
        placeId: p.placeId,
        name: p.structuredFormat.mainText.text,
        details: p.structuredFormat.secondaryText?.text ?? null,
      }));

    return { ok: true, value: suggestions };
  } catch (err: any) {
    console.error('Error in address search:', err);
    return { ok: false, status: 502, error: 'Address search failed: ' + err.message };
  }
}

/** Coordinates and formatted address of a place the user picked. */
export async function lookupPlace(
  placeId: string,
  session?: string
): Promise<PlacesResult<PlaceLocation>> {
  if (!/^[\w-]+$/.test(placeId)) return { ok: false, status: 400, error: 'Invalid place id' };

  const apiKey = googleKey();
  if (!apiKey) return { ok: false, status: 503, error: 'Address search not configured' };

  try {
    const params = new URLSearchParams({ languageCode: 'en' });
    if (session) params.set('sessionToken', session);

    const googleRes = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${params}`,
      {
        headers: {
          'X-Goog-Api-Key': apiKey,
          // Essentials fields only; the caller already has the place's name from the suggestion
          'X-Goog-FieldMask': 'id,formattedAddress,location',
        },
      }
    );
    const body: any = await googleRes.json();

    if (!googleRes.ok || !body?.location) {
      console.error('Google place details failed:', googleRes.status, googleError(body));
      return { ok: false, status: 502, error: 'Could not load that place' };
    }

    return {
      ok: true,
      value: {
        placeId: body.id ?? placeId,
        address: body.formattedAddress ?? null,
        lat: body.location.latitude,
        lng: body.location.longitude,
      },
    };
  } catch (err: any) {
    console.error('Error loading place:', err);
    return { ok: false, status: 502, error: 'Could not load that place: ' + err.message };
  }
}
