'use client';

import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { feature } from 'topojson-client';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e6eef3' } }],
};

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
  if (mode === 'combined') {
    return ['match', ['get', 'status'], 'filled', '#047857', 'not_this_year', '#6B7280', '#1D4ED8'];
  }
  if (mode === 'score') return 'rgba(15, 23, 42, 0.3)';
  return '#ffffff';
}

function lineWidth(mode) {
  return [
    'case',
    ['boolean', ['feature-state', 'selected'], false], 2.6,
    ['boolean', ['feature-state', 'hover'], false], 1.8,
    mode === 'combined' ? 1.45 : 0.4,
  ];
}

export function zipLayerFilter(filters) {
  const clauses = ['all'];
  if (filters.market) clauses.push(['==', ['get', 'market'], filters.market]);
  if (filters.state) clauses.push(['==', ['get', 'state'], filters.state]);
  if (filters.minScore > 0) clauses.push(['>=', ['to-number', ['get', 'score']], Number(filters.minScore)]);
  if (filters.residentialOnly) clauses.push(['!=', ['get', 'residential'], false]);
  if (filters.status) clauses.push(['==', ['get', 'status'], filters.status]);
  return clauses.length > 1 ? clauses : null;
}

function propertiesOf(row) {
  return {
    zcta: row.zcta,
    market: row.market || '',
    state: row.state || '',
    residential: row.residential !== false,
    score: Number.isFinite(Number(row.score)) ? Number(row.score) : 0,
    status: row.status || 'unfilled',
  };
}

function buildCollections(topology, zctas) {
  const byId = new Map(zctas.map((row) => [row.zcta, row]));
  const collection = feature(topology, topology.objects.zcta);
  const polygons = [];
  const seen = new Set();
  for (const item of collection.features) {
    const id = String(item.id ?? item.properties?.zcta ?? '').padStart(5, '0');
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
    if (seen.has(row.zcta) || row.lat == null || row.lon == null) continue;
    pointIds.add(row.zcta);
    points.push({
      type: 'Feature',
      id: row.zcta,
      properties: propertiesOf(row),
      geometry: { type: 'Point', coordinates: [row.lon, row.lat] },
    });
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

function applyPaint(map, mode) {
  if (!map.getLayer('zip-fill')) return;
  map.setPaintProperty('zip-fill', 'fill-color', fillColor(mode));
  map.setPaintProperty('zip-line', 'line-color', lineColor(mode));
  map.setPaintProperty('zip-line', 'line-width', lineWidth(mode));
  map.setPaintProperty('zip-circle', 'circle-color', fillColor(mode));
  map.setPaintProperty('zip-circle', 'circle-stroke-color', mode === 'status' ? '#ffffff' : lineColor(mode));
  map.setPaintProperty('zip-circle', 'circle-stroke-width', [
    'case',
    ['boolean', ['feature-state', 'selected'], false], 2.5,
    mode === 'combined' ? 1.6 : 1,
  ]);
}

function applyFilter(map, filters) {
  const filter = zipLayerFilter(filters);
  for (const layer of ['zip-fill', 'zip-line', 'zip-circle']) {
    if (map.getLayer(layer)) map.setFilter(layer, filter);
  }
}

function setFlag(map, pointIds, id, flag) {
  const source = pointIds.has(id) ? 'zip-points' : 'zips';
  if (!map.getSource(source)) return;
  map.setFeatureState({ source, id }, flag);
}

function pushStatus(map, pointIds, updates) {
  if (!updates.length) return;
  const polygonUpdates = [];
  const pointUpdates = [];
  for (const update of updates) {
    const diff = {
      id: update.zcta,
      addOrUpdateProperties: [{ key: 'status', value: update.status || 'unfilled' }],
    };
    if (pointIds.has(update.zcta)) pointUpdates.push(diff);
    else polygonUpdates.push(diff);
  }
  const write = (sourceId, diffs) => {
    const source = map.getSource(sourceId);
    if (!source || !diffs.length) return;
    for (let i = 0; i < diffs.length; i += 1500) {
      source.updateData({ update: diffs.slice(i, i + 1500) });
    }
  };
  write('zips', polygonUpdates);
  write('zip-points', pointUpdates);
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
  focusNonce,
  focusZcta,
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
  const seenZctasRef = useRef(null);
  if (seenZctasRef.current !== zctas) {
    seenZctasRef.current = zctas;
    lookupRef.current = new Map(zctas.map((row) => [row.zcta, row]));
  }
  const [sourcesReady, setSourcesReady] = useState(false);
  const [mapError, setMapError] = useState('');

  propsRef.current = {
    zctas, filters, colorMode, selected, colleges, stores, showColleges, showStores,
    selectMode, bounds, focusZcta, onZipClick, onBoxSelect, onGeometry,
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let map;
    let cancelled = false;
    let hovered = null;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const ac = new AbortController();

    (async () => {
      try {
        const [mod, topologyResponse] = await Promise.all([
          import('maplibre-gl'),
          fetch('/territory/zcta.json', { signal: ac.signal }),
        ]);
        if (cancelled) return;
        if (!topologyResponse.ok) throw new Error('Zip boundaries did not load.');
        const topology = await topologyResponse.json();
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

        let styleFailed = false;
        const giveUpOnStyle = setTimeout(() => {
          if (!cancelled && !map.isStyleLoaded() && !styleFailed) {
            styleFailed = true;
            map.setStyle(EMPTY_STYLE);
          }
        }, 7000);
        map.on('load', () => clearTimeout(giveUpOnStyle));
        map.on('error', (event) => {
          const message = event?.error?.message || '';
          if (!styleFailed && /style/i.test(message) && !map.isStyleLoaded()) {
            styleFailed = true;
            clearTimeout(giveUpOnStyle);
            map.setStyle(EMPTY_STYLE);
          }
        });

        const addLayers = () => {
          if (cancelled || map.getSource('zips')) return;
          const built = buildCollections(topology, propsRef.current.zctas);
          pointIdsRef.current = built.pointIds;
          statusShadowRef.current = new Map(
            propsRef.current.zctas.map((row) => [row.zcta, row.status || 'unfilled'])
          );
          map.addSource('zips', { type: 'geojson', data: built.polygons });
          map.addSource('zip-points', { type: 'geojson', data: built.points });
          const pins = pinCollections(propsRef.current.colleges, propsRef.current.stores);
          map.addSource('colleges', { type: 'geojson', data: pins.colleges });
          map.addSource('stores', { type: 'geojson', data: pins.stores });
          map.addLayer({
            id: 'zip-fill',
            type: 'fill',
            source: 'zips',
            paint: { 'fill-color': fillColor(propsRef.current.colorMode), 'fill-opacity': 0.86 },
          });
          map.addLayer({
            id: 'zip-line',
            type: 'line',
            source: 'zips',
            paint: {
              'line-color': lineColor(propsRef.current.colorMode),
              'line-width': lineWidth(propsRef.current.colorMode),
            },
          });
          map.addLayer({
            id: 'zip-circle',
            type: 'circle',
            source: 'zip-points',
            paint: {
              'circle-radius': 6,
              'circle-color': fillColor(propsRef.current.colorMode),
              'circle-opacity': 0.92,
              'circle-stroke-width': 1,
              'circle-stroke-color': '#ffffff',
            },
          });
          map.addLayer({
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
          map.addLayer({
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
          applyFilter(map, propsRef.current.filters);
          for (const id of propsRef.current.selected) setFlag(map, built.pointIds, id, { selected: true });
          selectedShadowRef.current = new Set(propsRef.current.selected);
          propsRef.current.onGeometry?.({
            polygons: built.polygons.features.length,
            circles: built.points.features.length,
          });
          setSourcesReady(true);
        };
        map.on('style.load', addLayers);

        let start = null;
        let moved = false;
        let suppressClick = false;
        let popup = null;
        const box = boxRef.current;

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
          const hits = map.queryRenderedFeatures(bbox, { layers: ['zip-fill', 'zip-circle'] });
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
          const zipLayers = ['zip-fill', 'zip-circle'].filter((id) => map.getLayer(id));
          const hits = zipLayers.length ? map.queryRenderedFeatures(event.point, { layers: zipLayers }) : [];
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
            const zipLayers = ['zip-fill', 'zip-circle'].filter((id) => map.getLayer(id));
            const hits = zipLayers.length ? map.queryRenderedFeatures(event.point, { layers: zipLayers }) : [];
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
            title.textContent = row?.placeName || `Zip ${next}`;
            const meta = document.createElement('div');
            const score = row?.score == null ? '—' : Math.round(Number(row.score));
            meta.textContent = `${row?.market || 'No market'} · ${score}`;
            tip.append(title, meta);
          });
          map.on('mouseout', () => {
            if (hovered) setFlag(map, pointIdsRef.current, hovered, { hover: false });
            hovered = null;
            if (tipRef.current) tipRef.current.hidden = true;
          });
        }
      } catch (err) {
        if (!cancelled) setMapError(err instanceof Error ? err.message : 'The map could not start.');
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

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
      if (statusShadowRef.current.get(row.zcta) !== status) {
        updates.push({ zcta: row.zcta, status });
        statusShadowRef.current.set(row.zcta, status);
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
    if (!map || !sourcesReady || !bounds) return;
    const nextBounds = propsRef.current.bounds;
    if (!nextBounds) return;
    map.fitBounds(nextBounds, { padding: 36, maxZoom: 9, duration: fitNonce ? 400 : 0 });
  }, [fitNonce, sourcesReady]);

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

  return (
    <div className="tp-map-slot">
      <div className="tp-map" ref={containerRef} role="application" aria-label="Territory map">
        <div ref={boxRef} className="tp-box" />
        <div ref={tipRef} className="tp-tip" hidden />
        {mapError ? <div className="tp-map-error" role="alert">{mapError}</div> : null}
        {!sourcesReady && !mapError ? <div className="tp-map-loading">Drawing zip boundaries…</div> : null}
      </div>
    </div>
  );
}
