/**
 * Hot-spot score, explained as four parts of 25 points.
 * The stored score stays the source of truth. These parts are computed
 * from fields already on the zip so the detail panel can show the mix.
 */

function asNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** 0 at or below zeroAt, 25 at or above fullAt, linear between. */
export function risingPart(value, zeroAt, fullAt) {
  const n = asNumber(value);
  if (n == null) return null;
  if (n <= zeroAt) return 0;
  if (n >= fullAt) return 25;
  return (25 * (n - zeroAt)) / (fullAt - zeroAt);
}

/** 25 at or inside fullAt, 0 at or beyond zeroAt, linear between. */
export function fallingPart(value, fullAt, zeroAt) {
  const n = asNumber(value);
  if (n == null) return null;
  if (n <= fullAt) return 25;
  if (n >= zeroAt) return 0;
  return (25 * (zeroAt - n)) / (zeroAt - fullAt);
}

export function scoreBreakdown(row) {
  return [
    {
      id: 'home',
      label: 'Home value vs state',
      hint: '0 at 0.9× median, full at 1.5×',
      points: risingPart(row?.homeValueRatio, 0.9, 1.5),
    },
    {
      id: 'sherwin',
      label: 'Sherwin-Williams',
      hint: 'Full within 5 mi, 0 at 25',
      points: fallingPart(row?.swMiles, 5, 25),
    },
    {
      id: 'college',
      label: 'Four-year college',
      hint: '500+ undergrads, full within 10 mi',
      points: fallingPart(row?.collegeMiles, 10, 40),
    },
    {
      id: 'housing',
      label: 'Housing units',
      hint: '0 at 1,000 units, full at 5,000',
      points: risingPart(row?.housingUnits, 1000, 5000),
    },
  ];
}
