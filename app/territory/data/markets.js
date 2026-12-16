/**
 * Kept empty on purpose.
 *
 * This repository is public. Do not commit zip-code market data, scores,
 * statuses, or hire notes here. The planner reads them from private
 * Supabase through /api/territory, which middleware already requires a
 * session for. Public ZCTA geometry lives in public/territory/zcta.json.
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
