/**
 * Scaffold for territory market data.
 *
 * This repository is public. Do not commit real zip-code market data,
 * territory assignments, or hire preferences here. Load those from a
 * private store later and pass them into TerritoryMap.
 *
 * Keep TerritoryMap a server component, or serve polygons from an
 * authenticated route under /api/territory (middleware already requires
 * a session for that prefix).
 *
 * @typedef {Object} ZipMarket
 * @property {string} zip
 * @property {'filled' | 'unfilled' | 'unknown'} status
 * @property {number | null} households
 * @property {number | null} opportunityScore
 * @property {boolean} hirePreference
 * @property {string} [note]
 */

/** @type {ZipMarket[]} */
export const zipMarkets = [];

/**
 * @typedef {Object} Territory
 * @property {string} id
 * @property {string} name
 * @property {'filled' | 'unfilled'} status
 * @property {string[]} zips
 */

/** @type {Territory[]} */
export const territories = [];

/**
 * @typedef {Object} HirePreference
 * @property {string} zip
 * @property {number} priority
 * @property {string} [note]
 */

/** @type {HirePreference[]} */
export const hirePreferences = [];
