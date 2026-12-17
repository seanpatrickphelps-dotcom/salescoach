'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toCsv } from '../../../lib/territory/csv.mjs';
import {
  formatMedianYearBuilt,
  searchBlob,
  yearBuiltActive,
  yearBuiltLabel,
  YEAR_BUILT_MAX,
  YEAR_BUILT_MIN,
} from '../../../lib/territory/mapFilter.mjs';
import { unpackZctas } from '../../../lib/territory/rows.mjs';
import { SCORE_TIERS } from '../../../lib/territory/scoreColor.mjs';
import { scoreBreakdown } from '../../../lib/territory/score.mjs';
import { STATUS_COLOR, STATUS_LABEL, STATUS_OUTLINE } from '../../../lib/territory/status.mjs';
import '../planner.css';

const TerritoryMap = dynamic(() => import('./TerritoryMap'), { ssr: false });

const COLOR_MODE_KEY = 'territory-color-mode';
const COLOR_MODES = [['status', 'Status'], ['score', 'Score'], ['combined', 'Both']];
const ROW_HEIGHT = 64;
const LIST_HEAD = 44;
const IMPORT_EXAMPLE = `zip,status,intern_name,notes
80202,filled,Alex Kim,Sample hire note
80301,unfilled,,`;

function formatScore(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function formatMoney(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

function formatMiles(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 })} mi`;
}

function formatRatio(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })}× state median`;
}

function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

async function readJson(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return body;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function boundsOf(rows) {
  let west = 180;
  let south = 90;
  let east = -180;
  let north = -90;
  let count = 0;
  for (const row of rows) {
    if (row.lat == null || row.lon == null) continue;
    west = Math.min(west, row.lon);
    east = Math.max(east, row.lon);
    south = Math.min(south, row.lat);
    north = Math.max(north, row.lat);
    count += 1;
  }
  if (!count) return null;
  if (west === east) {
    west -= 0.15;
    east += 0.15;
  }
  if (south === north) {
    south -= 0.15;
    north += 0.15;
  }
  return [[west, south], [east, north]];
}

function matchesFilters(row, filters) {
  if (filters.market && row.market !== filters.market) return false;
  if (filters.state && row.state !== filters.state) return false;
  if (filters.status && (row.status || 'unfilled') !== filters.status) return false;
  if (filters.minScore > 0 && !(Number(row.score) >= filters.minScore)) return false;
  if (filters.minHomes > 0 && !(Number(row.housingUnits) >= filters.minHomes)) return false;
  if (yearBuiltActive(filters.yearMin, filters.yearMax)) {
    const year = Number(row.medianYearBuilt);
    if (!Number.isFinite(year) || year < filters.yearMin || year > filters.yearMax) return false;
  }
  if (filters.residentialOnly && row.residential === false) return false;
  if (!filters.query) return true;
  return searchBlob(row).includes(filters.query);
}

function countLine(group, withAverage) {
  const text = `${group.filled.toLocaleString('en-US')} filled · ${group.unfilled.toLocaleString('en-US')} unfilled · ${group.notThisYear.toLocaleString('en-US')} not this year`;
  return withAverage ? `${text} · avg ${group.avg ?? '—'}` : text;
}

function compareRows(a, b, key, direction) {
  const sign = direction === 'asc' ? 1 : -1;
  const left = a[key];
  const right = b[key];
  if (left == null && right == null) return a.zcta.localeCompare(b.zcta);
  if (left == null) return 1;
  if (right == null) return -1;
  if (typeof left === 'number' && typeof right === 'number') {
    return (left - right) * sign || a.zcta.localeCompare(b.zcta);
  }
  return String(left).localeCompare(String(right)) * sign || a.zcta.localeCompare(b.zcta);
}

function summarize(rows) {
  const groups = new Map();
  for (const row of rows) {
    const market = row.market || 'Unassigned';
    if (!groups.has(market)) {
      groups.set(market, { market, filled: 0, unfilled: 0, notThisYear: 0, score: 0, scored: 0, count: 0 });
    }
    const group = groups.get(market);
    group.count += 1;
    if (row.status === 'filled') group.filled += 1;
    else if (row.status === 'not_this_year') group.notThisYear += 1;
    else group.unfilled += 1;
    if (row.score != null) {
      group.score += Number(row.score);
      group.scored += 1;
    }
  }
  const markets = [...groups.values()].map((group) => ({
    ...group,
    avg: group.scored ? Math.round(group.score / group.scored) : null,
  }));
  markets.sort((a, b) => b.unfilled - a.unfilled || a.market.localeCompare(b.market));
  const totals = markets.reduce((sum, group) => ({
    filled: sum.filled + group.filled,
    unfilled: sum.unfilled + group.unfilled,
    notThisYear: sum.notThisYear + group.notThisYear,
    count: sum.count + group.count,
  }), { filled: 0, unfilled: 0, notThisYear: 0, count: 0 });
  return { markets, totals };
}

export default function TerritoryPlanner({ username, allowedStates: initialAllowedStates = null }) {
  const [allowedStates, setAllowedStates] = useState(initialAllowedStates);
  const [zctas, setZctas] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [stores, setStores] = useState([]);
  const [source, setSource] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [market, setMarket] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [status, setStatus] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [minHomes, setMinHomes] = useState(0);
  const [yearMin, setYearMin] = useState(YEAR_BUILT_MIN);
  const [yearMax, setYearMax] = useState(YEAR_BUILT_MAX);
  const [residentialOnly, setResidentialOnly] = useState(true);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState('score');
  const [sortDir, setSortDir] = useState('desc');
  const [colorMode, setColorMode] = useState('status');
  useEffect(() => {
    const saved = window.localStorage.getItem(COLOR_MODE_KEY);
    if (COLOR_MODES.some(([id]) => id === saved)) setColorMode(saved);
  }, []);
  function chooseColorMode(id) {
    setColorMode(id);
    window.localStorage.setItem(COLOR_MODE_KEY, id);
  }
  const [showColleges, setShowColleges] = useState(false);
  const [showStores, setShowStores] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [active, setActive] = useState(null);
  const [view, setView] = useState('map');
  const [fitNonce, setFitNonce] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [focus, setFocus] = useState(null);
  const [statusVersion, setStatusVersion] = useState(0);
  const [geometry, setGeometry] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const summaryRef = useRef(null);
  const skipFitRef = useRef(true);
  const scopeFitRef = useRef(false);

  useEffect(() => {
    const ac = new AbortController();
    (async () => {
      try {
        const [zipResponse, pinResponse] = await Promise.all([
          fetch('/api/territory/zctas', { signal: ac.signal }),
          fetch('/api/territory/pins', { signal: ac.signal }),
        ]);
        const zipBody = await readJson(zipResponse);
        if (Object.prototype.hasOwnProperty.call(zipBody, 'allowedStates')) {
          setAllowedStates(zipBody.allowedStates);
        }
        setZctas(unpackZctas(zipBody));
        setSource(zipBody.source || '');
        setStatusVersion(1);
        if (pinResponse.ok) {
          const pinBody = await pinResponse.json();
          setColleges(pinBody.colleges || []);
          setStores(pinBody.stores || []);
        }
      } catch (err) {
        if (err.name !== 'AbortError') setLoadError(err.message || 'Territory data could not be loaded.');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const queryText = query.trim().toLowerCase();
  const filters = useMemo(() => ({
    market,
    state: stateFilter,
    status,
    minScore,
    minHomes,
    yearMin,
    yearMax,
    residentialOnly,
    query: queryText,
  }), [market, stateFilter, status, minScore, minHomes, yearMin, yearMax, residentialOnly, queryText]);
  const summaryBase = useMemo(
    () => zctas.filter((row) => {
      if (residentialOnly && row.residential === false) return false;
      if (minScore > 0 && !(Number(row.score) >= minScore)) return false;
      if (minHomes > 0 && !(Number(row.housingUnits) >= minHomes)) return false;
      if (yearBuiltActive(yearMin, yearMax)) {
        const year = Number(row.medianYearBuilt);
        if (!Number.isFinite(year) || year < yearMin || year > yearMax) return false;
      }
      return true;
    }),
    [zctas, residentialOnly, minScore, minHomes, yearMin, yearMax]
  );
  const summary = useMemo(() => summarize(summaryBase), [summaryBase]);
  const filtered = useMemo(() => {
    const rows = zctas.filter((row) => matchesFilters(row, filters));
    rows.sort((a, b) => compareRows(a, b, sortKey, sortDir));
    return rows;
  }, [zctas, filters, sortKey, sortDir]);
  const bounds = useMemo(
    () => boundsOf(filtered) || (allowedStates ? boundsOf(zctas) : null),
    [filtered, allowedStates, zctas]
  );
  useEffect(() => {
    if (!allowedStates?.length || scopeFitRef.current || !zctas.length) return;
    scopeFitRef.current = true;
    setFitNonce((value) => value + 1);
  }, [allowedStates, zctas]);
  useEffect(() => {
    if (skipFitRef.current) {
      skipFitRef.current = false;
      return undefined;
    }
    // Search settles after typing. Market and state fit on the next frame.
    const delay = queryText ? 280 : 0;
    const id = setTimeout(() => setFitRequest((value) => value + 1), delay);
    return () => clearTimeout(id);
  }, [market, stateFilter, queryText]);
  useEffect(() => {
    const root = summaryRef.current;
    if (!root) return;
    const chip = root.querySelector('.tp-chip.is-on');
    if (!chip) return;
    const left = chip.offsetLeft - (root.clientWidth - chip.offsetWidth) / 2;
    root.scrollLeft = Math.max(0, left);
  }, [market, summary.markets.length]);
  const activeFilterCount = [market, stateFilter, status, minScore > 0, minHomes > 0, yearBuiltActive(yearMin, yearMax), residentialOnly === false, queryText].filter(Boolean).length;
  const states = useMemo(
    () => [...new Set(zctas.map((row) => row.state).filter(Boolean))].sort(),
    [zctas]
  );
  const activeRow = useMemo(
    () => zctas.find((row) => row.zcta === active) || null,
    [zctas, active]
  );

  function toggleSort(key) {
    if (sortKey === key) setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'zcta' || key === 'placeName' || key === 'market' || key === 'status' ? 'asc' : 'desc');
    }
  }

  function mergeUpdates(updates, updatedAt, updatedBy) {
    const byId = new Map(updates.map((update) => [update.zcta, update]));
    setZctas((rows) => rows.map((row) => {
      const update = byId.get(row.zcta);
      if (!update) return row;
      return {
        ...row,
        status: update.status,
        ...(Object.prototype.hasOwnProperty.call(update, 'internName') ? { internName: update.internName } : {}),
        ...(Object.prototype.hasOwnProperty.call(update, 'notes') ? { notes: update.notes } : {}),
        updatedAt: updatedAt || new Date().toISOString(),
        updatedBy: updatedBy || username,
      };
    }));
    setStatusVersion((version) => version + 1);
  }

  async function patchUpdates(updates) {
    let updatedAt = null;
    let updatedBy = username;
    for (let i = 0; i < updates.length; i += 400) {
      const body = await readJson(await fetch('/api/territory/status', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ updates: updates.slice(i, i + 400) }),
      }));
      updatedAt = body.updatedAt || updatedAt;
      updatedBy = body.updatedBy || updatedBy;
    }
    mergeUpdates(updates, updatedAt, updatedBy);
  }

  async function applyStatus(statusValue, ids) {
    if (!ids.length) return;
    setBusy(true);
    setNotice('');
    try {
      await patchUpdates(ids.map((zcta) => ({ zcta, status: statusValue })));
      setNotice(`Updated ${ids.length.toLocaleString('en-US')} ${ids.length === 1 ? 'zip' : 'zips'}.`);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openZip(zcta) {
    setActive(zcta);
    setFocus({ zcta, nonce: Date.now() });
    if (window.innerWidth < 960) setView('map');
  }

  function onZipClick(zcta, { additive }) {
    if (!zcta) {
      setActive(null);
      return;
    }
    if (additive) {
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(zcta)) next.delete(zcta);
        else next.add(zcta);
        return next;
      });
    }
    setActive(zcta);
  }

  function showBestUnfilled() {
    setStatus('unfilled');
    setMinScore(75);
    setSortKey('score');
    setSortDir('desc');
    setFitRequest((value) => value + 1);
  }

  function clearFilters() {
    setMarket('');
    setStateFilter(allowedStates?.length === 1 ? allowedStates[0] : '');
    setStatus('');
    setMinScore(0);
    setMinHomes(0);
    setYearMin(YEAR_BUILT_MIN);
    setYearMax(YEAR_BUILT_MAX);
    setQuery('');
    setResidentialOnly(true);
  }

  function onBoxSelect(ids, { additive }) {
    setSelected((prev) => {
      if (!additive) return new Set(ids);
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    setNotice(ids.length ? `Selected ${ids.length.toLocaleString('en-US')} zips in the box.` : 'No zips in that box.');
  }

  const bulkRef = useRef(null);
  useEffect(() => {
    const bar = bulkRef.current;
    if (!bar) return undefined;
    const place = () => {
      const sheet = document.querySelector('.tp-detail');
      const visible = sheet && sheet.getClientRects().length > 0 && window.innerWidth < 960;
      if (!visible) {
        bar.style.bottom = '';
        return;
      }
      const top = sheet.getBoundingClientRect().top;
      bar.style.bottom = `${Math.max(12, window.innerHeight - top + 8)}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      bar.style.bottom = '';
    };
  }, [active, selected.size, view, loading]);

  async function exportAll() {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/territory/export');
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'Export failed.');
      }
      downloadBlob(await response.blob(), 'territory-zips.csv');
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <main className="tp-screen">
        <article>
          <p className="tp-kicker">Territory planner</p>
          <h1>Map data is unavailable</h1>
          <p>{loadError}</p>
        </article>
      </main>
    );
  }

  const emptyTitle = queryText
    ? `No zips match "${queryText.slice(0, 80)}".`
    : 'No zips match these filters.';
  const emptyHint = queryText
    ? 'Try a zip, city, market, or intern name.'
    : 'Clear a filter or lower the minimum score.';

  return (
    <main className="tp" data-detail={activeRow ? 'open' : 'closed'} data-bulk={selected.size > 0 ? 'true' : 'false'} data-view={view}>
      <header className="tp-header">
        <div className="tp-brand">
          <img src="/cwp-logo.png" alt="College Works" />
          <div>
            <h1>Territory Planner</h1>
            <p className="tp-user">Signed in as <strong>{username}</strong></p>
          </div>
        </div>
        <div className="tp-header-actions">
          <div className="tp-view-toggle" role="tablist" aria-label="Planner view">
            <button type="button" className="tp-btn" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
            <button type="button" className="tp-btn" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
          </div>
          <form action="/api/territory/logout" method="POST">
            <button type="submit" className="tp-btn tp-logout">Log out</button>
          </form>
        </div>
      </header>

      {source === 'fixture' ? (
        <div className="tp-sample">Sample map. Scores and statuses are fake. Connect Supabase to load real territories.</div>
      ) : null}

      <div className="tp-summary" aria-label="Markets" ref={summaryRef}>
        {summary.markets.length === 1 ? null : (
          <button
            type="button"
            className={`tp-chip${market === '' ? ' is-on' : ''}`}
            aria-pressed={market === ''}
            onClick={() => setMarket('')}
          >
            <b>All markets</b>
            <span>{countLine(summary.totals)}</span>
          </button>
        )}
        {summary.markets.map((group) => (
          <button
            key={group.market}
            type="button"
            className={`tp-chip${(summary.markets.length === 1 ? market === '' || market === group.market : market === group.market) ? ' is-on' : ''}`}
            aria-pressed={summary.markets.length === 1 ? market === '' || market === group.market : market === group.market}
            onClick={() => {
              if (summary.markets.length === 1) {
                setMarket(group.market);
                return;
              }
              setMarket((current) => (current === group.market ? '' : group.market));
            }}
          >
            <b>{group.market}</b>
            <span>{countLine(group, true)}</span>
          </button>
        ))}
      </div>

      <div className="tp-filters" data-open={filtersOpen ? 'true' : 'false'}>
        <button
          type="button"
          className="tp-btn tp-filters-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {filtersOpen ? 'Hide filters' : 'Filters'}{activeFilterCount ? ` · ${activeFilterCount}` : ''}
        </button>
        <div className="tp-field">
          <label htmlFor="tp-market">Market</label>
          <select
            id="tp-market"
            value={summary.markets.length === 1 ? summary.markets[0].market : market}
            disabled={summary.markets.length === 1}
            onChange={(event) => setMarket(event.target.value)}
          >
            {summary.markets.length === 1 ? null : <option value="">All markets</option>}
            {summary.markets.map((group) => <option key={group.market} value={group.market}>{group.market}</option>)}
          </select>
        </div>
        <div className="tp-field">
          <label htmlFor="tp-state">State</label>
          <select
            id="tp-state"
            value={allowedStates?.length === 1 ? allowedStates[0] : stateFilter}
            disabled={allowedStates?.length === 1}
            onChange={(event) => setStateFilter(event.target.value)}
          >
            {allowedStates?.length === 1 ? null : <option value="">All states</option>}
            {(allowedStates?.length === 1 ? allowedStates : states).map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
        </div>
        <div className="tp-field">
          <label htmlFor="tp-status">Status</label>
          <select id="tp-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Any status</option>
            <option value="unfilled">Unfilled</option>
            <option value="filled">Filled</option>
            <option value="not_this_year">Not this year</option>
          </select>
        </div>
        <div className="tp-field tp-score-field">
          <label htmlFor="tp-score">Minimum score {minScore}</label>
          <input id="tp-score" type="range" min="0" max="100" value={minScore} onChange={(event) => setMinScore(Number(event.target.value))} />
        </div>
        <div className="tp-field tp-homes-field">
          <label htmlFor="tp-homes">Minimum homes {minHomes ? `${minHomes.toLocaleString('en-US')}+` : '0'}</label>
          <input
            id="tp-homes"
            type="range"
            min="0"
            max="20000"
            step="500"
            value={minHomes}
            aria-valuetext={minHomes ? `${minHomes.toLocaleString('en-US')} or more homes` : 'No minimum homes'}
            onChange={(event) => setMinHomes(Number(event.target.value))}
          />
        </div>
        <div className="tp-field tp-year-field">
          <label id="tp-year-label" htmlFor="tp-year-min">{yearBuiltLabel(yearMin, yearMax)}</label>
          <div className="tp-year-range">
            <div className="tp-year-track" aria-hidden="true">
              <span style={{
                left: `${((yearMin - YEAR_BUILT_MIN) / (YEAR_BUILT_MAX - YEAR_BUILT_MIN)) * 100}%`,
                width: `${((yearMax - yearMin) / (YEAR_BUILT_MAX - YEAR_BUILT_MIN)) * 100}%`,
              }}
              />
            </div>
            <input
              id="tp-year-min"
              className="tp-year-min"
              type="range"
              min={YEAR_BUILT_MIN}
              max={YEAR_BUILT_MAX}
              step="1"
              value={yearMin}
              aria-label={`Earliest year built ${yearMin === YEAR_BUILT_MIN ? '1939 or earlier' : yearMin}`}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (next > yearMax) {
                  setYearMin(yearMax);
                  setYearMax(next);
                } else {
                  setYearMin(next);
                }
              }}
            />
            <input
              id="tp-year-max"
              className="tp-year-max"
              type="range"
              min={YEAR_BUILT_MIN}
              max={YEAR_BUILT_MAX}
              step="1"
              value={yearMax}
              aria-label={`Latest year built ${yearMax}`}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (next < yearMin) {
                  setYearMax(yearMin);
                  setYearMin(next);
                } else {
                  setYearMax(next);
                }
              }}
            />
          </div>
        </div>
        <label className="tp-check">
          <input type="checkbox" checked={residentialOnly} onChange={(event) => setResidentialOnly(event.target.checked)} />
          Residential only
        </label>
        <div className="tp-field tp-search-field">
          <label htmlFor="tp-search">Search</label>
          <input id="tp-search" type="search" value={query} placeholder="Zip, place, market, intern" onChange={(event) => setQuery(event.target.value)} />
        </div>
        <div className="tp-actions">
          <button type="button" className="tp-btn tp-best" onClick={showBestUnfilled}>Best unfilled</button>
          <button type="button" className="tp-btn" onClick={() => setImportOpen(true)}>Import CSV</button>
          <button type="button" className="tp-btn" disabled={busy} onClick={exportAll}>Export all zips</button>
          <button
            type="button"
            className="tp-btn"
            onClick={() => downloadBlob(new Blob([toCsv(filtered)], { type: 'text/csv;charset=utf-8' }), 'territory-list.csv')}
          >
            Export filtered list
          </button>
        </div>
      </div>

      <ColorBy mode={colorMode} onChange={chooseColorMode} className="tp-modebar" />

      <div className="tp-workspace" data-view={view}>
        <section className="tp-list-pane" aria-label="Zip list">
          <ZipList
            rows={filtered}
            loading={loading}
            emptyTitle={emptyTitle}
            emptyHint={emptyHint}
            selected={selected}
            active={active}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={toggleSort}
            onToggle={(row, index, event) => {
              if (event.shiftKey) {
                setSelected((prev) => {
                  const next = new Set(prev);
                  const anchor = prevAnchor(filtered, prev, index);
                  const [start, end] = [anchor, index].sort((a, b) => a - b);
                  for (let i = start; i <= end; i += 1) next.add(filtered[i].zcta);
                  return next;
                });
                return;
              }
              setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(row.zcta)) next.delete(row.zcta);
                else next.add(row.zcta);
                return next;
              });
            }}
            onToggleAll={() => {
              setSelected((prev) => {
                const next = new Set(prev);
                const every = filtered.length > 0 && filtered.every((row) => next.has(row.zcta));
                for (const row of filtered) {
                  if (every) next.delete(row.zcta);
                  else next.add(row.zcta);
                }
                return next;
              });
            }}
            onOpen={openZip}
          />
        </section>
        <section className="tp-map-pane" data-detail={activeRow ? 'open' : 'closed'}>
          <TerritoryMap
            zctas={zctas}
            filters={filters}
            colorMode={colorMode}
            selected={selected}
            statusVersion={statusVersion}
            colleges={colleges}
            stores={stores}
            showColleges={showColleges}
            showStores={showStores}
            selectMode={selectMode}
            bounds={bounds}
            fitNonce={fitNonce}
            fitRequest={fitRequest}
            focusNonce={focus?.nonce || 0}
            focusZcta={focus?.zcta || null}
            detailOpen={Boolean(activeRow)}
            layoutKey={`${view}-${colorMode}-${status}-${minScore}-${minHomes}-${yearMin}-${yearMax}-${active ? 'open' : 'shut'}-${filtersOpen ? 'filters' : 'compact'}`}
            onZipClick={onZipClick}
            onBoxSelect={onBoxSelect}
            onGeometry={setGeometry}
          />
          <div className="tp-map-tools">
            <ColorBy mode={colorMode} onChange={chooseColorMode} className="tp-colorby" />
            <button type="button" className="tp-btn" aria-pressed={showColleges} onClick={() => setShowColleges((value) => !value)}>Colleges</button>
            <button type="button" className="tp-btn" aria-pressed={showStores} onClick={() => setShowStores((value) => !value)}>Sherwin-Williams</button>
            <button type="button" className="tp-btn" aria-pressed={selectMode} onClick={() => setSelectMode((value) => !value)}>
              {selectMode ? 'Selecting' : 'Select area'}
            </button>
            <button type="button" className="tp-btn" onClick={() => setFitNonce((value) => value + 1)}>Fit</button>
          </div>
          {activeFilterCount > 0 ? (
            <button type="button" className="tp-clear" onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
          <Legend mode={colorMode} showColleges={showColleges} showStores={showStores} geometry={geometry} dimmed={activeFilterCount > 0} />
          {activeRow ? (
            <ZipDetail
              row={activeRow}
              busy={busy}
              onClose={() => setActive(null)}
              onSave={async (draft) => {
                setBusy(true);
                setNotice('');
                try {
                  await patchUpdates([{
                    zcta: activeRow.zcta,
                    status: draft.status,
                    internName: draft.internName.trim() || null,
                    notes: draft.notes.trim() || null,
                  }]);
                  setNotice(`Saved ${activeRow.zcta}.`);
                } catch (err) {
                  setNotice(err.message);
                  throw err;
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : null}
        </section>
      </div>

      {selected.size > 0 ? (
        <div className="tp-bulk" role="region" aria-label="Bulk status" ref={bulkRef}>
          <strong>{selected.size.toLocaleString('en-US')} selected</strong>
          <button type="button" className="primary" disabled={busy} onClick={() => applyStatus('filled', [...selected])}>Filled</button>
          <button type="button" disabled={busy} onClick={() => applyStatus('unfilled', [...selected])}>Unfilled</button>
          <button type="button" disabled={busy} onClick={() => applyStatus('not_this_year', [...selected])}>Not this year</button>
          <button type="button" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      ) : null}

      {notice ? <div className="tp-alert" role="status" style={{ position: 'fixed', left: 12, top: 8, zIndex: 8, background: '#fff', padding: '8px 10px', borderRadius: 10 }}>{notice}</div> : null}

      {importOpen ? (
        <ImportDialog
          busy={busy}
          onClose={() => setImportOpen(false)}
          onCommit={async (rows, updatedAt, updatedBy) => {
            mergeUpdates(rows, updatedAt, updatedBy);
            setImportOpen(false);
            setNotice(`Imported ${rows.length.toLocaleString('en-US')} ${rows.length === 1 ? 'zip' : 'zips'}.`);
          }}
        />
      ) : null}
    </main>
  );
}

function prevAnchor(rows, selected, index) {
  for (let i = index - 1; i >= 0; i -= 1) {
    if (selected.has(rows[i].zcta)) return i;
  }
  return index;
}

function ZipList({ rows, loading, emptyTitle, emptyHint, selected, active, sortKey, sortDir, onSort, onToggle, onToggleAll, onOpen }) {
  const scrollerRef = useRef(null);
  const headRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(480);
  const allChecked = rows.length > 0 && rows.every((row) => selected.has(row.zcta));
  const someChecked = rows.some((row) => selected.has(row.zcta));

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const measure = () => setHeight(el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, rows.length]);

  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = someChecked && !allChecked;
  }, [someChecked, allChecked]);

  const start = Math.max(0, Math.floor((scrollTop - LIST_HEAD) / ROW_HEIGHT) - 8);
  const count = Math.ceil(height / ROW_HEIGHT) + 16;
  const slice = rows.slice(start, start + count);
  const mark = (key) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  if (loading) {
    return <div className="tp-empty-list" role="status"><p>Loading zip data…</p></div>;
  }
  if (!rows.length) {
    return (
      <>
        <div className="tp-list-meta">0 zips</div>
        <div className="tp-empty-list" role="status">
          <p>{emptyTitle}</p>
          <p>{emptyHint}</p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="tp-list-meta">{rows.length.toLocaleString('en-US')} zips</div>
      <div
        className="tp-list-scroll"
        ref={scrollerRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div className="tp-list-head">
          <input
            ref={headRef}
            type="checkbox"
            checked={allChecked}
            onChange={onToggleAll}
            aria-label="Select all listed zips"
          />
          <button type="button" onClick={() => onSort('score')}>Score{mark('score')}</button>
          <button type="button" onClick={() => onSort('placeName')}>Place{mark('placeName')}</button>
          <button type="button" className="tp-col-market" onClick={() => onSort('market')}>Market{mark('market')}</button>
          <button type="button" onClick={() => onSort('status')}>Status{mark('status')}</button>
        </div>
        <div style={{ height: rows.length * ROW_HEIGHT, position: 'relative' }}>
          {slice.map((row, offset) => {
            const index = start + offset;
            return (
              <div
                key={row.zcta}
                className={`tp-row${active === row.zcta ? ' is-active' : ''}${selected.has(row.zcta) ? ' is-selected' : ''}`}
                style={{ top: index * ROW_HEIGHT }}
              >
                <input
                  type="checkbox"
                  checked={selected.has(row.zcta)}
                  aria-label={`Select ${row.zcta}`}
                  onChange={(event) => onToggle(row, index, event.nativeEvent)}
                />
                <button type="button" className="open" onClick={() => onOpen(row.zcta)}>
                  <div className="tp-score" style={{ color: Number(row.score) >= 75 ? '#9A3412' : '#111827' }}>
                    {row.score == null ? '—' : Math.round(Number(row.score))}
                  </div>
                </button>
                <button
                  type="button"
                  className="open"
                  title={[row.placeName, row.zcta, row.state, row.internName].filter(Boolean).join(' · ') || row.zcta}
                  onClick={() => onOpen(row.zcta)}
                >
                  <div className="place">{row.placeName || `Zip ${row.zcta}`}</div>
                  <div className="meta">{row.zcta}{row.state ? ` · ${row.state}` : ''}{row.internName ? ` · ${row.internName}` : ''}</div>
                </button>
                <div className="market tp-col-market" title={`Market: ${row.market || 'Unassigned'}. State: ${row.state || '—'}`}>
                  <div className="name">{row.market || 'Unassigned'}</div>
                  <div className="meta">State {row.state || '—'}</div>
                </div>
                <div className="tp-status">
                  <span className="tp-dot" style={{ '--c': STATUS_COLOR[row.status] || STATUS_COLOR.unfilled }} />
                  {STATUS_LABEL[row.status] || 'Unfilled'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function ColorBy({ mode, onChange, className }) {
  return (
    <div className={className} role="group" aria-label="Color by">
      <span className="tp-colorby-label">Color by</span>
      {COLOR_MODES.map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={`tp-btn${className === 'tp-colorby' ? ' tp-mode' : ''}`}
          data-color-mode={id}
          aria-pressed={mode === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Legend({ mode, showColleges, showStores, geometry, dimmed }) {
  const [open, setOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const [dotInfo, setDotInfo] = useState(false);
  useEffect(() => {
    if (window.matchMedia('(max-width: 959px)').matches) setOpen(false);
    setReady(true);
  }, []);
  const title = mode === 'status' ? 'Status' : mode === 'score' ? 'Score' : 'Score and status';
  const dots = geometry?.circles || 0;
  return (
    <div className={`tp-legend${open ? ' is-open' : ''}${ready ? ' is-ready' : ''}`} data-mode={mode}>
      <button type="button" className="tp-legend-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{title}</span>
        <span className="tp-legend-pips" aria-hidden="true">
          {Object.entries(STATUS_COLOR).map(([id, color]) => <i key={id} style={{ background: color }} />)}
        </span>
      </button>
      {open ? (
        <div className="tp-legend-body">
          {mode === 'status' ? (
            Object.entries(STATUS_LABEL).map(([id, label]) => (
              <div key={id} className="tp-swatch"><span className="tp-dot" style={{ '--c': STATUS_COLOR[id] }} />{label}</div>
            ))
          ) : (
            <>
              {SCORE_TIERS.map((tier) => (
                <div key={tier.label} className="tp-swatch">
                  <span className="tp-dot" style={{ '--c': tier.color }} />
                  {tier.label}
                </div>
              ))}
              {mode === 'score' ? (
                <p className="tp-legend-note">Filled zips are gray, with a green outline.</p>
              ) : (
                <>
                  <p className="tp-legend-note">Fill is the score. Outline is the status.</p>
                  {Object.entries(STATUS_LABEL).map(([id, label]) => (
                    <div key={id} className="tp-swatch">
                      <span className="tp-outline-swatch" style={{ '--c': STATUS_OUTLINE[id] }} />
                      {label}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
          {mode !== 'status' ? (
            <div className="tp-swatch"><span className="tp-dot tp-dot-ring" style={{ '--c': STATUS_COLOR.filled }} />Filled marker</div>
          ) : null}
          {showColleges ? <div className="tp-swatch"><span className="tp-dot" style={{ '--c': '#6D28D9' }} />College, sized by enrollment</div> : null}
          {showStores ? <div className="tp-swatch"><span className="tp-dot" style={{ '--c': '#0F766E' }} />Sherwin-Williams</div> : null}
          {dimmed ? (
            <div className="tp-swatch"><span className="tp-dot" style={{ '--c': '#C5CDD6' }} />Filtered out</div>
          ) : null}
          {dots > 0 ? (
            <>
              <button type="button" className="tp-info" aria-expanded={dotInfo} onClick={() => setDotInfo((value) => !value)}>
                {dots.toLocaleString('en-US')} dots
              </button>
              {dotInfo ? <p className="tp-legend-note">These zips use a dot because no boundary was available.</p> : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ZipDetail({ row, busy, onClose, onSave }) {
  const [draft, setDraft] = useState(() => ({
    status: row.status || 'unfilled',
    internName: row.internName || '',
    notes: row.notes || '',
  }));
  const [message, setMessage] = useState('');

  useEffect(() => {
    setDraft({
      status: row.status || 'unfilled',
      internName: row.internName || '',
      notes: row.notes || '',
    });
    setMessage('');
  }, [row]);

  if (!draft) return null;
  const dirty = draft.status !== (row.status || 'unfilled')
    || draft.internName !== (row.internName || '')
    || draft.notes !== (row.notes || '');
  const score = Number(row.score);

  return (
    <form
      className="tp-detail"
      onSubmit={async (event) => {
        event.preventDefault();
        setMessage('');
        try {
          await onSave(draft);
          setMessage('Saved');
        } catch (err) {
          setMessage(err.message || 'Save failed.');
        }
      }}
    >
      <div className="tp-scroll">
      <div className="tp-grab" />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div className="tp-kicker">Market {row.market || 'Unassigned'} · State {row.state || '—'}</div>
          <h2>
            <span>{row.placeName || 'Zip'}</span>
            <span className="tp-zip">{row.zcta}</span>
          </h2>
        </div>
        <button type="button" className="tp-btn" onClick={onClose} aria-label="Close">Close</button>
      </div>
      <div className="tp-badges">
        {row.top100 ? <span className="tp-badge hot">Top 100{row.top100Production != null ? ` · ${formatNumber(row.top100Production)}` : ''}</span> : null}
        {row.newMarket ? <span className="tp-badge">New market</span> : null}
        {row.residential === false ? <span className="tp-badge">Not residential</span> : null}
      </div>
      <div className="tp-score-hero" style={{ color: score >= 75 ? '#9A3412' : '#111827' }}>
        {formatScore(row.score)}
      </div>
      <div className="tp-meter" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, score || 0))}%` }} /></div>
      <p className="tp-score-caption">45 pts homes · 25 pts home value · 20 pts Sherwin-Williams density · 10 pts winter</p>
      <div className="tp-parts">
        {scoreBreakdown(row).map((part) => {
          const width = part.points == null || !part.max ? 0 : Math.max(0, Math.min(100, (part.points / part.max) * 100));
          return (
            <div key={part.id} className="tp-part">
              <span>{part.label}</span>
              <b>{part.points == null ? '—' : `${formatScore(part.points)}/${part.max}`}</b>
              <div className="tp-part-bar" aria-hidden="true"><span style={{ width: `${width}%` }} /></div>
              <small>{part.hint}</small>
            </div>
          );
        })}
      </div>
      <label>Status</label>
      <div className="tp-seg">
        {Object.entries(STATUS_LABEL).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={draft.status === id}
            onClick={() => setDraft((current) => ({ ...current, status: id }))}
          >
            {label}
          </button>
        ))}
      </div>
      <label htmlFor="tp-intern">Intern</label>
      <input
        id="tp-intern"
        value={draft.internName}
        maxLength={200}
        onChange={(event) => setDraft((current) => ({ ...current, internName: event.target.value }))}
      />
      <label htmlFor="tp-notes">Notes</label>
      <textarea
        id="tp-notes"
        value={draft.notes}
        maxLength={4000}
        onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
      />
      <dl className="tp-stats">
        <div><dt>Home value vs state</dt><dd>{formatRatio(row.homeValueRatio)}</dd></div>
        <div><dt>Median home value</dt><dd>{formatMoney(row.medianHomeValue)}</dd></div>
        <div><dt>Median income</dt><dd>{formatMoney(row.medianIncome)}</dd></div>
        <div><dt>Housing units</dt><dd>{formatNumber(row.housingUnits)}</dd></div>
        <div><dt>Median year built</dt><dd>{formatMedianYearBuilt(row.medianYearBuilt)}</dd></div>
        <div><dt>Owner-occupied</dt><dd>{formatNumber(row.ownerOccupiedUnits)}</dd></div>
        <div><dt>Owner homes within 10 mi</dt><dd>{formatNumber(row.ownerHomes10mi)}</dd></div>
        <div><dt>Nearest Sherwin-Williams</dt><dd>{formatMiles(row.swMiles)}</dd></div>
        <div><dt>Nearest 4-year college</dt><dd>{formatMiles(row.collegeMiles)}{row.nearestCollege ? ` · ${row.nearestCollege}` : ''}</dd></div>
      </dl>
      </div>
      <div className="row-actions">
        <button type="submit" className="primary" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {message ? <p className={message === 'Saved' ? 'tp-ok' : 'message'}>{message}</p> : null}
      {row.updatedBy ? <p className="meta">Updated by {row.updatedBy}{formatWhen(row.updatedAt) ? ` · ${formatWhen(row.updatedAt)}` : ''}</p> : null}
    </form>
  );
}

function ImportDialog({ busy, onClose, onCommit }) {
  const [report, setReport] = useState(null);
  const [csv, setCsv] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function preview(text) {
    setPending(true);
    setError('');
    setReport(null);
    try {
      const body = await readJson(await fetch('/api/territory/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ csv: text, commit: false }),
      }));
      setReport(body);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="tp-modal-back" role="presentation" onMouseDown={onClose}>
      <div
        className="tp-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tp-import-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="tp-import-title">Import CSV</h2>
        <p>
          This updates status, intern, and notes for zips already on the map.
          It does not add zips or change scores.
        </p>
        <p>The file needs a header row. <b>zip</b> and <b>status</b> are required. <b>intern_name</b> and <b>notes</b> are optional.</p>
        <ul>
          <li><b>zip</b> — five digits, for example 80202</li>
          <li><b>status</b> — filled (Filled), unfilled (Unfilled), or not_this_year (Not this year)</li>
          <li><b>intern_name</b> — the intern in that zip, if there is one</li>
          <li><b>notes</b> — a hire note, if there is one</li>
        </ul>
        <p>Example:</p>
        <pre className="tp-example">{IMPORT_EXAMPLE}</pre>
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            setCsv(text);
            await preview(text);
          }}
        />
        {pending ? <p>Checking rows…</p> : null}
        {error ? <p className="message">{error}</p> : null}
        {report ? (
          <>
            <p>
              {report.summary.valid.toLocaleString('en-US')} valid, {report.summary.invalid.toLocaleString('en-US')} with errors.
            </p>
            {report.errors?.length ? (
              <ul className="tp-error-list">
                {report.errors.map((item) => (
                  <li key={`${item.line}-${item.zip}-${item.message}`}>Line {item.line}{item.zip ? ` (${item.zip})` : ''}: {item.message}</li>
                ))}
              </ul>
            ) : null}
            {report.errorCount > report.errors.length ? (
              <p>{(report.errorCount - report.errors.length).toLocaleString('en-US')} more errors are not shown.</p>
            ) : null}
            {report.preview?.length ? (
              <table>
                <thead><tr><th>Zip</th><th>Status</th><th>Intern</th><th>Notes</th></tr></thead>
                <tbody>
                  {report.preview.map((row) => (
                    <tr key={`${row.line}-${row.zip}`}>
                      <td>{row.zip}</td>
                      <td>{STATUS_LABEL[row.status] || row.status}</td>
                      <td>{row.internName}</td>
                      <td>{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </>
        ) : null}
        <div className="row-actions">
          <button type="button" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="primary"
            disabled={pending || busy || !report?.summary?.valid}
            onClick={async () => {
              setPending(true);
              setError('');
              try {
                const body = await readJson(await fetch('/api/territory/import', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ csv, commit: true }),
                }));
                await onCommit(body.appliedRows || [], body.updatedAt, body.updatedBy);
              } catch (err) {
                setError(err.message);
                setPending(false);
              }
            }}
          >
            {report?.summary?.valid ? `Import ${report.summary.valid.toLocaleString('en-US')} valid rows` : 'Import'}
          </button>
        </div>
      </div>
    </div>
  );
}
