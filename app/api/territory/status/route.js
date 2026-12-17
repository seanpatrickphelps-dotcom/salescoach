import { NextResponse } from 'next/server';
import { requireTerritoryUser, territoryErrorResponse } from '../../../../lib/territory/api.mjs';
import { applyStatusUpdates } from '../../../../lib/territory/db.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function PATCH(request) {
  const auth = await requireTerritoryUser();
  if (auth.error) return auth.error;
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send a JSON body.' }, { status: 400 });
  }
  try {
    const result = await applyStatusUpdates(body?.updates, auth.user.username, auth.user.allowedStates);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    });
  } catch (err) {
    return territoryErrorResponse(err);
  }
}
