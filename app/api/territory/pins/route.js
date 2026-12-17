import { NextResponse } from 'next/server';
import { requireTerritoryUser, territoryErrorResponse } from '../../../../lib/territory/api.mjs';
import { dataSource, loadPins } from '../../../../lib/territory/db.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  const auth = await requireTerritoryUser();
  if (auth.error) return auth.error;
  try {
    const pins = await loadPins(auth.user.allowedStates);
    return NextResponse.json(
      { source: dataSource(), ...pins },
      { headers: { 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex, nofollow' } }
    );
  } catch (err) {
    return territoryErrorResponse(err);
  }
}
