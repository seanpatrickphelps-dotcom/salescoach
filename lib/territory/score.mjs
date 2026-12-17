/**
 * Hot-spot score, explained as four parts: 45 homes, 25 home value,
 * 20 Sherwin-Williams density, and 10 winter. The stored score stays the
 * source of truth. These parts are computed from fields already on the zip.
 * Homes use housing units, the same size basis the planner already loads.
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

function countLabel(value) {
  return Math.round(value).toLocaleString('en-US');
}

function milesLabel(miles) {
  return Number.isInteger(miles)
    ? String(miles)
    : miles.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

/** Distance-only Sherwin-Williams credit when store density is unavailable. */
export function swSoftFloor(miles) {
  const n = asNumber(miles);
  if (n == null) return 0;
  if (n <= 10) return 8;
  return Math.min(1, Math.max(0, (25 - n) / 15)) * 8;
}

function homesPart(row) {
  const own = asNumber(row?.housingUnits);
  const basis = asNumber(row?.sizeBasisUnits);
  const units = basis != null ? basis : own;
  const ring = basis != null && basis !== own;
  let hint = 'Housing units unavailable';
  if (units != null) {
    hint = ring
      ? `${countLabel(units)} housing units, based on the surrounding 10-mile area`
      : `${countLabel(units)} housing units`;
  }
  return { points: risingPart(units, 1000, 5000, 45), hint };
}

function homeValuePart(row) {
  const ratio = asNumber(row?.homeValueRatio);
  if (ratio == null || ratio <= 0) {
    return { points: 12.5, hint: 'No home value data (midpoint credit)' };
  }
  return {
    points: risingPart(ratio, 0.9, 2, 25),
    hint: `${ratio.toLocaleString('en-US', { maximumFractionDigits: 2 })}× state median`,
  };
}

function sherwinPart(row) {
  const stores = asNumber(row?.swStores10mi);
  const density = asNumber(row?.swDensity10k);
  if (stores != null && stores > 0 && density != null) {
    const rate = density.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return {
      points: Math.min(density / 0.8649, 1) * 20,
      hint: `${countLabel(stores)} SW ${Math.round(stores) === 1 ? 'store' : 'stores'} within 10 mi · ${rate} per 10k homes`,
    };
  }
  const miles = asNumber(row?.swMiles);
  return {
    points: swSoftFloor(miles),
    hint: miles == null ? 'Nearest Sherwin-Williams unknown' : `Nearest SW ${milesLabel(miles)} mi (soft credit)`,
  };
}

export function scoreBreakdown(row) {
  const homes = homesPart(row);
  const homeValue = homeValuePart(row);
  const hdd = asNumber(row?.hdd);
  const sherwin = sherwinPart(row);
  return [
    {
      id: 'housing',
      label: 'Homes',
      hint: homes.hint,
      max: 45,
      points: homes.points,
    },
    {
      id: 'home',
      label: 'Home value vs state',
      hint: homeValue.hint,
      max: 25,
      points: homeValue.points,
    },
    {
      id: 'sherwin',
      label: 'Sherwin-Williams density',
      hint: sherwin.hint,
      max: 20,
      points: sherwin.points,
    },
    {
      id: 'winter',
      label: 'Winter',
      hint: hdd == null ? 'Heating degree days unavailable' : `${countLabel(hdd)} heating degree days`,
      max: 10,
      points: hdd == null ? 5 : risingPart(hdd, 4000, 5500, 10),
    },
  ];
}
