import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { TerritoryDataError } from './db.mjs';
import { TERRITORY_COOKIE, verifyTerritorySession } from './session.mjs';

export async function requireTerritoryUser() {
  const token = cookies().get(TERRITORY_COOKIE)?.value;
  const session = await verifyTerritorySession(token);
  if (!session) {
    return {
      user: null,
      error: NextResponse.json(
        { error: 'Unauthorized', login: '/territory/login' },
        { status: 401, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } }
      ),
    };
  }
  return { user: session, error: null };
}

export function territoryErrorResponse(err) {
  if (err instanceof TerritoryDataError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } }
    );
  }
  console.error(`Territory request failed: ${err instanceof Error ? err.message : 'unknown error'}`);
  return NextResponse.json(
    { error: 'Territory data could not be loaded.' },
    { status: 500, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } }
  );
}
