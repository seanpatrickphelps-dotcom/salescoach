/**
 * Hot-spot score, explained as three parts: 50 housing, 30 home value, 20 Sherwin-Williams.
 * The stored score stays the source of truth. These parts are computed
 * from fields already on the zip so the detail panel can show the mix.
 */

function asNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 0 at or below zeroAt, maxPoints at or above fullAt, linear between. */
export function risingPart(value, zeroAt, fullAt, maxPoints) {
  const n = asNumber(value);
  if (n == null) return null;
  if (n <= zeroAt) return 0;
  if (n >= fullAt) return maxPoints;
  return (maxPoints * (n - zeroAt)) / (fullAt - zeroAt);
}

/** maxPoints at or inside fullAt, 0 at or beyond zeroAt, linear between. */
export function fallingPart(value, fullAt, zeroAt, maxPoints) {
  const n = asNumber(value);
  if (n == null) return null;
  if (n <= fullAt) return maxPoints;
  if (n >= zeroAt) return 0;
  return (maxPoints * (zeroAt - n)) / (zeroAt - fullAt);
}

export function scoreBreakdown(row) {
  const homeValue = asNumber(row?.homeValueRatio);
  return [
    {
      id: 'housing',
      label: 'Housing units',
      hint: '0 at 1,000 units, full at 5,000',
      max: 50,
      points: risingPart(row?.housingUnits, 1000, 5000, 50),
    },
    {
      id: 'home',
      label: 'Home value vs state',
      hint: '0 at 0.9× median, full at 1.5×',
      max: 30,
      points: homeValue == null ? 15 : risingPart(homeValue, 0.9, 1.5, 30),
    },
    {
      id: 'sherwin',
      label: 'Sherwin-Williams',
      hint: 'Full within 5 mi, 0 at 25 mi',
      max: 20,
      points: fallingPart(row?.swMiles, 5, 25, 20),
    },
  ];
}
