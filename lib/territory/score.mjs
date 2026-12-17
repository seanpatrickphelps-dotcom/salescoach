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
  const units = asNumber(row?.housingUnits);
  const homeValue = asNumber(row?.homeValueRatio);
  const hdd = asNumber(row?.hdd);
  const sherwin = sherwinPart(row);
  return [
    {
      id: 'housing',
      label: 'Homes',
      hint: units == null ? 'Housing units unavailable' : `${countLabel(units)} housing units`,
      max: 45,
      points: risingPart(units, 1000, 5000, 45),
    },
    {
      id: 'home',
      label: 'Home value vs state',
      hint: homeValue == null
        ? 'No home-value ratio'
        : `${homeValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}× state median`,
      max: 25,
      points: homeValue == null ? 12.5 : risingPart(homeValue, 0.9, 2, 25),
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
