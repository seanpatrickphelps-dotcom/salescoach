import { NextResponse } from 'next/server';
import { requireTerritoryUser, territoryErrorResponse } from '../../../../lib/territory/api.mjs';
import { dataSource, loadTerritoryZctas } from '../../../../lib/territory/db.mjs';
import { packZctas } from '../../../../lib/territory/rows.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  const auth = await requireTerritoryUser();
  if (auth.error) return auth.error;
  try {
    const zctas = await loadTerritoryZctas(auth.user.allowedStates);
    const body = packZctas(zctas);
    return NextResponse.json(
      { source: dataSource(), count: zctas.length, allowedStates: auth.user.allowedStates, ...body },
      { headers: { 'Cache-Control': 'private, max-age=15', 'X-Robots-Tag': 'noindex, nofollow' } }
    );
  } catch (err) {
    return territoryErrorResponse(err);
  }
}
