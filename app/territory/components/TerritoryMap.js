'use client';

import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { feature } from 'topojson-client';
import { combineFilter, contextFilter, searchBlob, zctaId } from '../../../lib/territory/mapFilter.mjs';
import { statusLabel } from '../../../lib/territory/status.mjs';
import { DETAIL_MIN_ZOOM, geometryIndex, OVERVIEW_MAX_ZOOM, OVERVIEW_TOLERANCE, simplifyTopology } from '../../../lib/territory/zipSource.mjs';
import { ZCTA_URL } from '../../../lib/territory/zctaUrl.js';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e6eef3' } }],
};
const WEBGL_BLOCKED = 'Your browser blocked the map\'s graphics. Fully quit and reopen your browser, or try another browser.';
const STATES_URL = '/geography/us-states-10m.json';

function webGLBlocked(event) {
  const error = event?.error || {};
  const type = String(error.type || event?.type || '');
  const message = `${error.message || ''} ${error.statusMessage || ''}`;
  return /webgl/i.test(type) || /webgl|context loss/i.test(message);
}
const USER_LAYERS = ['zip-fill-overview', 'zip-line-overview', 'zip-fill', 'zip-line', 'zip-circle'];
const CONTEXT_LAYERS = [
  'zip-fill-context-overview', 'zip-line-context-overview',
  'zip-fill-context', 'zip-line-context', 'zip-circle-context',
];
const FILLED_LAYERS = ['zip-filled-casing-overview', 'zip-filled-casing'];
const HIT_LAYERS = ['zip-fill-overview', 'zip-fill', 'zip-circle'];
const POLYGON_SOURCES = ['zips-overview', 'zips'];

function statusColorExpression() {
  return ['match', ['get', 'status'], 'filled', '#0E9F6E', 'not_this_year', '#C5CDD6', '#004DE1'];
}

function heatColorExpression() {
  return [
    'interpolate', ['linear'], ['to-number', ['get', 'score']],
    0, '#E8EEF9',
    25, '#FDE68A',
    50, '#FB923C',
    75, '#EA580C',
    100, '#9A3412',
  ];
}

function fillColor(mode) {
  return mode === 'status' ? statusColorExpression() : heatColorExpression();
}

function lineColor(mode) {
  if (mode === 'status') {
    return ['match', ['get', 'status'], 'filled', '#064E3B', 'not_this_year', '#374151', '#FFFFFF'];
  }
  return ['match', ['get', 'status'], 'filled', '#047857', 'not_this_year', '#1F2937', '#1D4ED8'];
}

function filledClause() {
  return ['==', ['get', 'status'], 'filled'];
}

function lineWidth(mode) {
  // One zoom interpolate only. MapLibre rejects a case that contains two.
  const strong = mode === 'status' ? [0.35, 1.2, 2.2, 3] : [0.45, 1.4, 2.8, 3.6];
  const base = mode === 'status' ? [0.15, 0.45, 0.8, 1.2] : [0.25, 0.9, 1.7, 2.3];
  const at = (filled, plain) => [
    'case',
    ['boolean', ['feature-state', 'selected'], false], 3.4,
    ['boolean', ['feature-state', 'hover'], false], 2.6,
    filledClause(), filled,
    plain,
  ];
  return [
    'interpolate', ['linear'], ['zoom'],
    3, at(strong[0], base[0]),
    5, at(strong[1], base[1]),
    7, at(strong[2], base[2]),
    12, at(strong[3], base[3]),
  ];
}

function propertiesOf(row) {
  return {
    zcta: row.zcta,
    market: row.market || '',
    state: row.state || '',
    residential: row.residential !== false,
    score: Number.isFinite(Number(row.score)) ? Number(row.score) : 0,
    housingUnits: Number.isFinite(Number(row.housingUnits)) ? Number(row.housingUnits) : 0,
    medianYearBuilt: Number.isFinite(Number(row.medianYearBuilt)) ? Number(row.medianYearBuilt) : null,
    status: row.status || 'unfilled',
    q: searchBlob(row),
  };
}

function pointFeature(row) {
  return {
    type: 'Feature',
    id: row.zcta,
    properties: propertiesOf(row),
    geometry: { type: 'Point', coordinates: [row.lon, row.lat] },
  };
}

function buildCollections(topology, zctas) {
  const byId = new Map(zctas.map((row) => [zctaId(row.zcta), row]));
  const collection = feature(topology, topology.objects.zcta);
  const polygons = [];
  const seen = new Set();
  for (const item of collection.features) {
    const id = zctaId(item.id ?? item.properties?.zcta ?? '');
    const row = byId.get(id);
    if (!row || !item.geometry) continue;
    seen.add(id);
    polygons.push({
      type: 'Feature',
      id,
      properties: propertiesOf(row),
      geometry: item.geometry,
    });
  }
  const points = [];
  const pointIds = new Set();
  for (const row of zctas) {
    const id = zctaId(row.zcta);
    if (row.lat == null || row.lon == null) continue;
    if (seen.has(id)) continue;
    pointIds.add(id);
    points.push(pointFeature({ ...row, zcta: id }));
  }
  return {
    polygons: { type: 'FeatureCollection', features: polygons },
    points: { type: 'FeatureCollection', features: points },
    pointIds,
  };
}

function pinCollections(colleges, stores) {
  return {
    colleges: {
      type: 'FeatureCollection',
      features: (colleges || []).map((college) => ({
        type: 'Feature',
        id: college.id,
        properties: {
          title: college.name,
          detail: college.enrollment
            ? `${Number(college.enrollment).toLocaleString('en-US')} undergrads`
            : 'Enrollment not listed',
          enrollment: Number(college.enrollment) || 0,
        },
        geometry: { type: 'Point', coordinates: [college.lon, college.lat] },
      })),
    },
    stores: {
      type: 'FeatureCollection',
      features: (stores || []).map((store) => ({
        type: 'Feature',
        id: store.id,
        properties: {
          title: 'Sherwin-Williams',
          detail: [store.address, store.city, store.state].filter(Boolean).join(', '),
        },
        geometry: { type: 'Point', coordinates: [store.lon, store.lat] },
      })),
    },
  };
}

function firstLabelLayerId(map) {
  const layers = map.getStyle()?.layers || [];
  return layers.find((layer) => layer.type === 'symbol')?.id;
}

const PLACE_LABELS = ['label_city', 'label_city_capital', 'label_town', 'label_village', 'label_state', 'label_other'];

function reinforceLabelHalos(map) {
  for (const id of PLACE_LABELS) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'text-halo-color', '#ffffff');
    map.setPaintProperty(id, 'text-halo-width', 1.75);
    map.setPaintProperty(id, 'text-halo-blur', 0.5);
  }
}

function applyPaint(map, mode) {
  // Mode switches only repaint. They must not add layers, or a new fill
  // would land above the state lines and city labels.
  if (!map.getLayer('zip-fill') && !map.getLayer('zip-fill-overview')) return;
  for (const suffix of ['-overview', '']) {
    const fill = `zip-fill${suffix}`;
    const line = `zip-line${suffix}`;
    if (!map.getLayer(fill)) continue;
    map.setPaintProperty(fill, 'fill-color', fillColor(mode));
    map.setPaintProperty(line, 'line-color', lineColor(mode));
    map.setPaintProperty(line, 'line-width', lineWidth(mode));
  }
  if (!map.getLayer('zip-circle')) return;
  map.setPaintProperty('zip-circle', 'circle-color', fillColor(mode));
  map.setPaintProperty('zip-circle', 'circle-stroke-color', ['match', ['get', 'status'], 'filled', '#064E3B', '#ffffff']);
  map.setPaintProperty('zip-circle', 'circle-stroke-width', ['case', filledClause(), 2.5, 1.25]);
}

function applyFilter(map, filters) {
  const filter = combineFilter(filters, null);
  const filledFilter = combineFilter(filters, filledClause());
  const context = contextFilter(filters);
  for (const layer of USER_LAYERS) {
    if (map.getLayer(layer)) map.setFilter(layer, filter);
  }
  for (const layer of FILLED_LAYERS) {
    if (map.getLayer(layer)) map.setFilter(layer, filledFilter);
  }
  for (const layer of CONTEXT_LAYERS) {
    if (map.getLayer(layer)) map.setFilter(layer, context);
  }
}

function setFlag(map, pointIds, id, flag) {
  const sources = pointIds.has(id) ? ['zip-points'] : POLYGON_SOURCES;
  for (const source of sources) {
    if (map.getSource(source)) map.setFeatureState({ source, id }, flag);
  }
}

function pushStatus(map, pointIds, updates) {
  if (!updates.length) return;
  const polygonUpdates = [];
  const pointUpdates = [];
  for (const update of updates) {
    const id = zctaId(update.zcta);
    const properties = [
      { key: 'status', value: update.status || 'unfilled' },
      { key: 'q', value: update.q || '' },
    ];
    const diff = { id, addOrUpdateProperties: properties };
    if (pointIds.has(id)) pointUpdates.push(diff);
    else polygonUpdates.push(diff);
  }
  const write = (sourceId, diffs) => {
    const source = map.getSource(sourceId);
    if (!source || !diffs.length) return;
    for (let i = 0; i < diffs.length; i += 1500) {
      source.updateData({ update: diffs.slice(i, i + 1500) });
    }
  };
  write('zips-overview', polygonUpdates);
  write('zips', polygonUpdates);
  write('zip-points', pointUpdates);
}

function addPolygonLayers(map, source, idSuffix, part, mode, filters, beforeId, zoomRange) {
  const zoom = zoomRange;
  const id = (name) => (idSuffix ? `${name}-${idSuffix}` : name);
  const place = (layer) => {
    if (beforeId && map.getLayer(beforeId)) map.addLayer(layer, beforeId);
    else map.addLayer(layer);
  };
  if (part === 'context') {
    const context = contextFilter(filters);
    place({
      id: id('zip-fill-context'),
      type: 'fill',
      source,
      ...zoom,
      filter: context,
      paint: { 'fill-color': '#C5CDD6', 'fill-opacity': 0.72 },
    });
    place({
      id: id('zip-line-context'),
      type: 'line',
      source,
      ...zoom,
      filter: context,
      paint: {
        'line-color': '#94A3B8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.15, 8, 0.45],
        'line-opacity': 0.45,
      },
    });
    return;
  }
  place({
    id: id('zip-fill'),
    type: 'fill',
    source,
    ...zoom,
    paint: { 'fill-color': fillColor(mode), 'fill-opacity': 0.86 },
  });
  place({
    id: id('zip-filled-casing'),
    type: 'line',
    source,
    ...zoom,
    filter: combineFilter(filters, filledClause()),
    layout: { 'line-join': 'miter', 'line-cap': 'butt' },
    paint: {
      'line-color': '#ffffff',
      'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0, 5, 2.4, 8, 4.4, 12, 6],
      'line-opacity': 0.95,
    },
  });
  place({
    id: id('zip-line'),
    type: 'line',
    source,
    ...zoom,
    layout: { 'line-join': 'miter', 'line-cap': 'butt' },
    paint: {
      'line-color': lineColor(mode),
      'line-width': lineWidth(mode),
    },
  });
}

function loadLabel(state) {
  if (state.phase === 'download') {
    return state.pct == null ? 'Loading boundaries…' : `Loading boundaries… ${state.pct}%`;
  }
  if (state.phase === 'draw') return 'Drawing zip boundaries…';
  if (state.phase === 'wait') return 'Waiting for zip data…';
  return 'Starting the map…';
}

async function readTopology(signal, onProgress) {
  const response = await fetch(ZCTA_URL, { signal });
  if (!response.ok) throw new Error('Zip boundaries did not load.');
  if (!response.body) {
    onProgress(null);
    return JSON.stringify(await response.json());
  }
  const lengthHeader = Number(response.headers.get('content-length'));
  const length = Number.isFinite(lengthHeader) && lengthHeader > 0 ? lengthHeader : 0;
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  let trustworthy = length > 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (trustworthy && received <= length) onProgress(Math.min(88, Math.round((received / length) * 88)));
    else {
      trustworthy = false;
      onProgress(null);
    }
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export default function TerritoryMap({
  zctas,
  filters,
  colorMode,
  selected,
  statusVersion,
  colleges,
  stores,
  showColleges,
  showStores,
  selectMode,
  bounds,
  fitNonce,
  fitRequest,
  focusNonce,
  focusZcta,
  detailOpen,
  layoutKey,
  onZipClick,
  onBoxSelect,
  onGeometry,
}) {
  const containerRef = useRef(null);
  const boxRef = useRef(null);
  const tipRef = useRef(null);
  const mapRef = useRef(null);
  const propsRef = useRef({});
  const pointIdsRef = useRef(new Set());
  const statusShadowRef = useRef(new Map());
  const selectedShadowRef = useRef(new Set());
  const lookupRef = useRef(new Map());
  const addLayersRef = useRef(() => {});
  const seenZctasRef = useRef(null);
  if (seenZctasRef.current !== zctas) {
    seenZctasRef.current = zctas;
    lookupRef.current = new Map(zctas.map((row) => [row.zcta, row]));
  }
  const [sourcesReady, setSourcesReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [loadState, setLoadState] = useState({ phase: 'map', pct: 4 });

  propsRef.current = {
    zctas, filters, colorMode, selected, colleges, stores, showColleges, showStores,
    selectMode, bounds, focusZcta, detailOpen, onZipClick, onBoxSelect, onGeometry,
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let map;
    let cancelled = false;
    let onContextLost = null;
    let onContextRestored = null;
    let resizeObserver = null;
    let hovered = null;
    let topologyText = '';
    let topology = null;
    let detailIndex = null;
    let statesCollection = null;
    let styleReady = false;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const ac = new AbortController();

    const tryAddLayers = () => {
      if (cancelled || !map || !styleReady) return false;
      if (map.getSource('zips-overview')) return true;
      if (!topology && topologyText) {
        try {
          topology = JSON.parse(topologyText);
        } catch (err) {
          if (!cancelled) setMapError(err instanceof Error ? err.message : 'The map could not start.');
          return false;
        }
        topologyText = '';
      }
      if (!topology) return false;
      if (!propsRef.current.zctas?.length) {
        setLoadState({ phase: 'wait', pct: 90 });
        return false;
      }
      let built;
      try {
        if (!detailIndex) detailIndex = geometryIndex(topology);
        built = buildCollections(simplifyTopology(topology), propsRef.current.zctas);
      } catch (err) {
        if (!cancelled) setMapError(err instanceof Error ? err.message : 'The map could not start.');
        return false;
      }
      pointIdsRef.current = built.pointIds;
      statusShadowRef.current = new Map(
        propsRef.current.zctas.map((row) => [row.zcta, {
          status: row.status || 'unfilled',
          q: searchBlob(row),
        }])
      );
      const mode = propsRef.current.colorMode;
      const filters = propsRef.current.filters;
      map.addSource('zips-overview', {
        type: 'geojson',
        data: built.polygons,
        tolerance: OVERVIEW_TOLERANCE,
        buffer: 64,
        maxzoom: OVERVIEW_MAX_ZOOM,
      });
      map.addSource('zips', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        buffer: 64,
      });
      map.addSource('zip-points', { type: 'geojson', data: built.points });
      if (statesCollection) map.addSource('states', { type: 'geojson', data: statesCollection });
      const pins = pinCollections(propsRef.current.colleges, propsRef.current.stores);
      map.addSource('colleges', { type: 'geojson', data: pins.colleges });
      map.addSource('stores', { type: 'geojson', data: pins.stores });
      const labels = firstLabelLayerId(map);
      if (map.getSource('states')) {
        const outline = {
          id: 'state-outline',
          type: 'line',
          source: 'states',
          paint: {
            'line-color': '#1E293B',
            'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.25, 6, 1.8, 10, 2.4],
            'line-opacity': 0.9,
          },
        };
        if (labels) map.addLayer(outline, labels);
        else map.addLayer(outline);
      }
      const underOutline = map.getLayer('state-outline') ? 'state-outline' : labels;
      const overviewZoom = { maxzoom: OVERVIEW_MAX_ZOOM };
      const detailZoom = { minzoom: DETAIL_MIN_ZOOM };
      addPolygonLayers(map, 'zips-overview', 'overview', 'context', mode, filters, underOutline, overviewZoom);
      addPolygonLayers(map, 'zips-overview', 'overview', 'fill', mode, filters, underOutline, overviewZoom);
      addPolygonLayers(map, 'zips', '', 'context', mode, filters, underOutline, detailZoom);
      addPolygonLayers(map, 'zips', '', 'fill', mode, filters, underOutline, detailZoom);
      const context = contextFilter(filters);
      const underLabels = firstLabelLayerId(map);
      const addMarker = (layer) => {
        if (underLabels && map.getLayer(underLabels)) map.addLayer(layer, underLabels);
        else map.addLayer(layer);
      };
      addMarker({
        id: 'zip-circle-context',
        type: 'circle',
        source: 'zip-points',
        filter: context,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3, 8, 5, 12, 6],
          'circle-color': '#C5CDD6',
          'circle-opacity': 0.7,
          'circle-stroke-width': 1,
          'circle-stroke-color': '#94A3B8',
        },
      });
      addMarker({
        id: 'zip-circle',
        type: 'circle',
        source: 'zip-points',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4.5, 8, 7, 12, 9],
          'circle-color': fillColor(mode),
          'circle-opacity': 0.95,
          'circle-stroke-width': ['case', filledClause(), 2.5, 1.25],
          'circle-stroke-color': ['match', ['get', 'status'], 'filled', '#064E3B', '#ffffff'],
        },
      });
      addMarker({
        id: 'stores',
        type: 'circle',
        source: 'stores',
        layout: { visibility: propsRef.current.showStores ? 'visible' : 'none' },
        paint: {
          'circle-radius': 5,
          'circle-color': '#0F766E',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });
      addMarker({
        id: 'colleges',
        type: 'circle',
        source: 'colleges',
        layout: { visibility: propsRef.current.showColleges ? 'visible' : 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'enrollment'], 0, 5, 15000, 8, 40000, 14, 70000, 20],
          'circle-color': '#6D28D9',
          'circle-opacity': 0.88,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });
      reinforceLabelHalos(map);
      applyFilter(map, propsRef.current.filters);
      for (const id of propsRef.current.selected) setFlag(map, built.pointIds, id, { selected: true });
      selectedShadowRef.current = new Set(propsRef.current.selected);
      propsRef.current.onGeometry?.({
        polygons: built.polygons.features.length,
        circles: built.points.features.length,
      });
      let detailKey = '';
      const refreshDetail = () => {
        if (cancelled || !map.getSource('zips') || !detailIndex || !topology) return;
        if (map.getZoom() < DETAIL_MIN_ZOOM - 0.5) {
          if (!detailKey) return;
          detailKey = '';
          map.getSource('zips').setData({ type: 'FeatureCollection', features: [] });
          return;
        }
        const bounds = map.getBounds();
        const west = bounds.getWest() - 0.6;
        const south = bounds.getSouth() - 0.6;
        const east = bounds.getEast() + 0.6;
        const north = bounds.getNorth() + 0.6;
        const geometries = [];
        for (const entry of detailIndex) {
          const [minX, minY, maxX, maxY] = entry.bbox;
          if (maxX < west || minX > east || maxY < south || minY > north) continue;
          geometries.push(entry.geometry);
        }
        const key = `${west.toFixed(2)}:${south.toFixed(2)}:${east.toFixed(2)}:${north.toFixed(2)}:${geometries.length}`;
        if (key === detailKey) return;
        detailKey = key;
        const byId = new Map(propsRef.current.zctas.map((row) => [zctaId(row.zcta), row]));
        const features = [];
        if (geometries.length) {
          const collection = feature(topology, { type: 'GeometryCollection', geometries });
          for (const item of collection.features) {
            const id = zctaId(item.id);
            const row = byId.get(id);
            if (!row || !item.geometry) continue;
            const properties = propertiesOf(row);
            const shadow = statusShadowRef.current.get(row.zcta);
            if (shadow) {
              properties.status = shadow.status;
              properties.q = shadow.q;
            }
            features.push({ type: 'Feature', id, properties, geometry: item.geometry });
          }
        }
        map.getSource('zips').setData({ type: 'FeatureCollection', features });
        applyFilter(map, propsRef.current.filters);
        for (const id of propsRef.current.selected) setFlag(map, built.pointIds, id, { selected: true });
      };
      let detailPrimed = false;
      map.on('zoom', () => {
        const close = map.getZoom() >= DETAIL_MIN_ZOOM - 0.75;
        if (close && !detailPrimed) {
          detailPrimed = true;
          refreshDetail();
        } else if (!close) {
          detailPrimed = false;
        }
      });
      map.on('moveend', () => {
        detailPrimed = map.getZoom() >= DETAIL_MIN_ZOOM - 0.75;
        refreshDetail();
      });
      let revealed = false;
      const reveal = () => {
        if (revealed || cancelled) return;
        revealed = true;
        clearTimeout(giveUp);
        setSourcesReady(true);
        setLoadState({ phase: 'ready', pct: 100 });
      };
      const giveUp = setTimeout(reveal, 8000);
      map.once('idle', reveal);
      return true;
    };
    addLayersRef.current = tryAddLayers;

    (async () => {
      try {
        setLoadState({ phase: 'map', pct: 8 });
        const mod = await import('maplibre-gl');
        if (cancelled) return;
        const maplibregl = mod.default;
        maplibregl.setWorkerUrl('/territory/maplibre-gl-csp-worker.js');
        map = new maplibregl.Map({
          container,
          style: STYLE_URL,
          center: [-96.4, 39.2],
          zoom: 3.4,
          minZoom: 3,
          maxZoom: 13,
          maxPitch: 0,
          pitchWithRotate: false,
          dragRotate: false,
          touchPitch: false,
          attributionControl: { compact: true },
          fadeDuration: 0,
        });
        map.addControl(new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }), 'top-right');
        mapRef.current = map;
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled) map.resize();
        });
        resizeObserver.observe(map.getContainer());
        const canvas = map.getCanvas();
        onContextLost = (event) => {
          event.preventDefault();
          if (!cancelled) setMapError(WEBGL_BLOCKED);
        };
        onContextRestored = () => {
          if (cancelled) return;
          setMapError('');
          try { map.resize(); } catch { /* removed */ }
        };
        canvas.addEventListener('webglcontextlost', onContextLost);
        canvas.addEventListener('webglcontextrestored', onContextRestored);

        let styleFailed = false;
        const giveUpOnStyle = setTimeout(() => {
          if (!cancelled && !map.isStyleLoaded() && !styleFailed) {
            styleFailed = true;
            map.setStyle(EMPTY_STYLE);
          }
        }, 7000);
        map.on('load', () => clearTimeout(giveUpOnStyle));
        map.on('error', (event) => {
          if (webGLBlocked(event)) {
            if (!cancelled) setMapError(WEBGL_BLOCKED);
            return;
          }
          const message = event?.error?.message || '';
          const styleFailedToLoad = /failed to load|could not be loaded|ajaxerror/i.test(message);
          if (!styleFailed && styleFailedToLoad && !map.isStyleLoaded()) {
            styleFailed = true;
            clearTimeout(giveUpOnStyle);
            map.setStyle(EMPTY_STYLE);
          }
        });
        map.on('style.load', () => {
          styleReady = true;
          tryAddLayers();
        });

        let start = null;
        let moved = false;
        let suppressClick = false;
        let popup = null;
        const box = boxRef.current;

        const zipLayers = () => HIT_LAYERS.filter((id) => map.getLayer(id));

        map.on('mousedown', (event) => {
          if (!propsRef.current.selectMode) return;
          start = event.point;
          moved = false;
          map.dragPan.disable();
        });
        map.on('mousemove', (event) => {
          if (!start || !box) return;
          if (Math.abs(event.point.x - start.x) + Math.abs(event.point.y - start.y) > 6) moved = true;
          const left = Math.min(start.x, event.point.x);
          const top = Math.min(start.y, event.point.y);
          box.style.display = 'block';
          box.style.left = `${left}px`;
          box.style.top = `${top}px`;
          box.style.width = `${Math.abs(event.point.x - start.x)}px`;
          box.style.height = `${Math.abs(event.point.y - start.y)}px`;
        });
        map.on('mouseup', (event) => {
          if (!start) return;
          const from = start;
          start = null;
          if (box) box.style.display = 'none';
          if (!propsRef.current.selectMode) {
            map.dragPan.enable();
            return;
          }
          if (!moved) return;
          suppressClick = true;
          const bbox = [
            [Math.min(from.x, event.point.x), Math.min(from.y, event.point.y)],
            [Math.max(from.x, event.point.x), Math.max(from.y, event.point.y)],
          ];
          const layers = zipLayers();
          const hits = layers.length ? map.queryRenderedFeatures(bbox, { layers }) : [];
          const ids = [...new Set(hits.map((hit) => hit.properties?.zcta).filter(Boolean))];
          propsRef.current.onBoxSelect(ids, {
            additive: propsRef.current.selectMode || event.originalEvent.shiftKey,
          });
        });

        map.on('click', (event) => {
          if (suppressClick) {
            suppressClick = false;
            return;
          }
          const pinLayers = ['colleges', 'stores'].filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
          if (pinLayers.length && !propsRef.current.selectMode) {
            const pins = map.queryRenderedFeatures(event.point, { layers: pinLayers });
            if (pins.length) {
              const wrap = document.createElement('div');
              const title = document.createElement('strong');
              title.textContent = pins[0].properties?.title || 'Pin';
              const detail = document.createElement('div');
              detail.textContent = pins[0].properties?.detail || '';
              wrap.append(title, detail);
              popup?.remove();
              popup = new maplibregl.Popup({ closeButton: false, offset: 10, maxWidth: '240px' })
                .setLngLat(event.lngLat)
                .setDOMContent(wrap)
                .addTo(map);
              return;
            }
          }
          const layers = zipLayers();
          const hits = layers.length ? map.queryRenderedFeatures(event.point, { layers }) : [];
          if (!hits.length) {
            if (!propsRef.current.selectMode) propsRef.current.onZipClick(null, { additive: false });
            return;
          }
          propsRef.current.onZipClick(hits[0].properties.zcta, {
            additive: propsRef.current.selectMode || event.originalEvent.shiftKey,
          });
        });

        if (finePointer) {
          map.on('mousemove', (event) => {
            if (start) return;
            const layers = zipLayers();
            const hits = layers.length ? map.queryRenderedFeatures(event.point, { layers }) : [];
            map.getCanvas().style.cursor = hits.length ? 'pointer' : '';
            const next = hits[0]?.properties?.zcta || null;
            if (hovered && hovered !== next) setFlag(map, pointIdsRef.current, hovered, { hover: false });
            hovered = next;
            if (next) setFlag(map, pointIdsRef.current, next, { hover: true });
            const tip = tipRef.current;
            if (!tip) return;
            if (!next) {
              tip.hidden = true;
              return;
            }
            const row = lookupRef.current.get(next);
            tip.hidden = false;
            tip.style.transform = `translate(${event.point.x + 14}px, ${event.point.y + 14}px)`;
            tip.replaceChildren();
            const title = document.createElement('strong');
            title.textContent = row?.placeName || 'Zip';
            const meta = document.createElement('div');
            const score = row?.score == null ? '—' : Math.round(Number(row.score));
            meta.textContent = `${next} · ${statusLabel(row?.status)} · Score ${score}`;
            const where = document.createElement('div');
            where.textContent = `Market ${row?.market || 'Unassigned'} · State ${row?.state || '—'}`;
            tip.append(title, meta, where);
          });
          map.on('mouseout', () => {
            if (hovered) setFlag(map, pointIdsRef.current, hovered, { hover: false });
            hovered = null;
            if (tipRef.current) tipRef.current.hidden = true;
          });
        }

        setLoadState({ phase: 'download', pct: 12 });
        const statesPromise = fetch(STATES_URL)
          .then(async (response) => (response.ok ? response.json() : null))
          .catch(() => null);
        const [text, states] = await Promise.all([
          readTopology(ac.signal, (pct) => {
            if (!cancelled) setLoadState({ phase: 'download', pct });
          }),
          statesPromise,
        ]);
        topologyText = text;
        if (states?.objects?.states) {
          try {
            statesCollection = feature(states, states.objects.states);
          } catch {
            statesCollection = null;
          }
        }
        if (cancelled) return;
        setLoadState({ phase: 'draw', pct: 93 });
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (cancelled) return;
        tryAddLayers();
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        const message = err instanceof Error ? err.message : '';
        setMapError(webGLBlocked({ error: err }) ? WEBGL_BLOCKED : (message || 'The map could not start.'));
      }
    })();

    return () => {
      cancelled = true;
      addLayersRef.current = () => {};
      ac.abort();
      if (map) {
        resizeObserver?.disconnect();
        const canvas = map.getCanvas?.();
        canvas?.removeEventListener('webglcontextlost', onContextLost);
        canvas?.removeEventListener('webglcontextrestored', onContextRestored);
        map.remove();
      }
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    addLayersRef.current();
  }, [zctas]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    if (selectMode) map.dragPan.disable();
    else map.dragPan.enable();
  }, [selectMode, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    applyPaint(map, colorMode);
  }, [colorMode, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    applyFilter(map, filters);
  }, [filters, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    const updates = [];
    for (const row of zctas) {
      const status = row.status || 'unfilled';
      const q = searchBlob(row);
      const prev = statusShadowRef.current.get(row.zcta);
      if (!prev || prev.status !== status || prev.q !== q) {
        updates.push({ zcta: row.zcta, status, q });
        statusShadowRef.current.set(row.zcta, { status, q });
      }
    }
    pushStatus(map, pointIdsRef.current, updates);
  }, [statusVersion, sourcesReady, zctas]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    const prev = selectedShadowRef.current;
    for (const id of prev) {
      if (!selected.has(id)) setFlag(map, pointIdsRef.current, id, { selected: false });
    }
    for (const id of selected) {
      if (!prev.has(id)) setFlag(map, pointIdsRef.current, id, { selected: true });
    }
    selectedShadowRef.current = new Set(selected);
  }, [selected, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    const pins = pinCollections(colleges, stores);
    map.getSource('colleges')?.setData(pins.colleges);
    map.getSource('stores')?.setData(pins.stores);
  }, [colleges, stores, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    if (map.getLayer('colleges')) map.setLayoutProperty('colleges', 'visibility', showColleges ? 'visible' : 'none');
    if (map.getLayer('stores')) map.setLayoutProperty('stores', 'visibility', showStores ? 'visible' : 'none');
  }, [showColleges, showStores, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady) return;
    let cancelled = false;
    let tries = 0;
    let pending = false;
    const attempt = () => {
      if (cancelled || !mapRef.current) return;
      map.resize();
      const nextBounds = propsRef.current.bounds;
      const el = map.getContainer();
      if (!nextBounds || el.clientWidth < 40 || el.clientHeight < 48) {
        pending = Boolean(nextBounds);
        if (tries < 20) {
          tries += 1;
          requestAnimationFrame(attempt);
        }
        return;
      }
      pending = false;
      const narrow = window.innerWidth < 960;
      const detail = propsRef.current.detailOpen && !narrow;
      const maxX = Math.max(8, el.clientWidth / 2 - 16);
      const maxY = Math.max(8, el.clientHeight / 2 - 16);
      map.stop();
      map.fitBounds(nextBounds, {
        padding: {
          top: Math.min(narrow ? 56 : 48, maxY),
          bottom: Math.min(narrow ? 28 : 36, maxY),
          left: Math.min(12, maxX),
          right: Math.min(detail ? Math.min(360, el.clientWidth * 0.42) : 20, maxX),
        },
        maxZoom: 11,
        duration: (fitNonce || fitRequest) ? 400 : 0,
      });
    };
    const onResize = () => {
      if (!pending || cancelled) return;
      attempt();
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(map.getContainer());
    const frame = requestAnimationFrame(attempt);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [fitNonce, fitRequest, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !sourcesReady || !focusNonce) return;
    const row = lookupRef.current.get(propsRef.current.focusZcta);
    if (!row || row.lat == null || row.lon == null) return;
    map.easeTo({
      center: [row.lon, row.lat],
      zoom: Math.max(map.getZoom(), 8),
      duration: 450,
    });
  }, [focusNonce, sourcesReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    const id = requestAnimationFrame(() => map.resize());
    return () => cancelAnimationFrame(id);
  }, [layoutKey, sourcesReady]);

  const showProgress = !sourcesReady && !mapError;
  return (
    <div className="tp-map-slot">
      <div className="tp-map" ref={containerRef} role="application" aria-label="Territory map">
        <div ref={boxRef} className="tp-box" />
        <div ref={tipRef} className="tp-tip" hidden />
        {mapError ? <div className="tp-map-error" role="alert">{mapError}</div> : null}
        {showProgress ? (
          <div className="tp-map-loading" role="status">
            <div>{loadLabel(loadState)}</div>
            <div className={`tp-progress${loadState.pct == null ? ' is-indeterminate' : ''}`} aria-hidden="true">
              <span style={loadState.pct == null ? undefined : { width: `${loadState.pct}%` }} />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
