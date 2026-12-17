import { NextResponse } from 'next/server';
import { requireTerritoryUser, territoryErrorResponse } from '../../../../lib/territory/api.mjs';
import { parseCsv, validateImport } from '../../../../lib/territory/csv.mjs';
import { applyStatusUpdates, loadTerritoryZctas, TerritoryDataError, zctasOutsideScope } from '../../../../lib/territory/db.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_CHARS = 1_500_000;

export async function POST(request) {
  const auth = await requireTerritoryUser();
  if (auth.error) return auth.error;
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send a JSON body with a csv field.' }, { status: 400 });
  }
  const csv = body?.csv;
  if (typeof csv !== 'string' || !csv.trim()) {
    return NextResponse.json({ error: 'Choose a CSV file first.' }, { status: 400 });
  }
  if (csv.length > MAX_CHARS) {
    return NextResponse.json({ error: 'That CSV is too large.' }, { status: 400 });
  }

  try {
    const zctas = await loadTerritoryZctas(auth.user.allowedStates);
    const known = new Set(zctas.map((row) => row.zcta));
    const report = validateImport(parseCsv(csv), known);
    if (auth.user.allowedStates) {
      const mentioned = report.errors
        .filter((error) => error.message === 'Zip is not in the territory list.')
        .map((error) => error.zip);
      const outside = new Set(await zctasOutsideScope(mentioned, auth.user.allowedStates));
      if (outside.size) {
        for (const error of report.errors) {
          if (outside.has(error.zip)) error.message = 'Zip is outside your states.';
        }
        if (body.commit) {
          throw new TerritoryDataError('That zip is outside your states.', 403, 'forbidden_state');
        }
      }
    }
    if (report.fileError) {
      return NextResponse.json({ error: report.fileError }, { status: 400 });
    }
    const summary = {
      rows: report.valid.length + report.errors.length,
      valid: report.valid.length,
      invalid: report.errors.length,
    };
    const payload = {
      summary,
      preview: report.preview,
      errors: report.errors.slice(0, 80),
      errorCount: report.errors.length,
    };
    if (!body.commit) {
      return NextResponse.json({ commit: false, ...payload }, {
        headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
      });
    }
    if (!report.valid.length) {
      return NextResponse.json(
        { error: 'No valid rows to import.', commit: false, ...payload },
        { status: 400 }
      );
    }
    const result = await applyStatusUpdates(report.valid.map((row) => ({
      zcta: row.zcta,
      status: row.status,
      ...(Object.prototype.hasOwnProperty.call(row, 'internName') ? { internName: row.internName } : {}),
      ...(Object.prototype.hasOwnProperty.call(row, 'notes') ? { notes: row.notes } : {}),
    })), auth.user.username, auth.user.allowedStates);
    return NextResponse.json({
      commit: true,
      ...payload,
      applied: result.applied,
      updatedAt: result.updatedAt,
      updatedBy: result.updatedBy,
      appliedRows: report.valid.map((row) => ({
        zcta: row.zcta,
        status: row.status,
        ...(Object.prototype.hasOwnProperty.call(row, 'internName') ? { internName: row.internName } : {}),
        ...(Object.prototype.hasOwnProperty.call(row, 'notes') ? { notes: row.notes } : {}),
      })),
    }, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
  } catch (err) {
    return territoryErrorResponse(err);
  }
}
