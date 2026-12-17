import { NextResponse } from 'next/server';
import { requireTerritoryUser, territoryErrorResponse } from '../../../../lib/territory/api.mjs';
import { toCsv } from '../../../../lib/territory/csv.mjs';
import { loadTerritoryZctas } from '../../../../lib/territory/db.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  const auth = await requireTerritoryUser();
  if (auth.error) return auth.error;
  try {
    const zctas = await loadTerritoryZctas(auth.user.allowedStates);
    const csv = toCsv(zctas);
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="territory-zips.csv"',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch (err) {
    return territoryErrorResponse(err);
  }
}
