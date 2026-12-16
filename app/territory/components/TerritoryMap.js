/**
 * Placeholder for the zip-code territory map.
 *
 * Next step: draw `markets` as polygons with Leaflet or Mapbox from
 * GeoJSON supplied at request time. This file does not load a map library.
 */
export default function TerritoryMap({ markets = [] }) {
  const loaded = markets.length > 0;

  return (
    <section
      id="map"
      style={{
        background: 'white',
        border: '2px solid #000000',
        padding: '28px 24px 32px',
      }}
    >
      <div style={{
        fontSize: '11px',
        color: '#004DE1',
        fontWeight: '800',
        letterSpacing: '2px',
        textTransform: 'uppercase',
        marginBottom: '8px',
      }}>
        Territory map
      </div>
      <h2 style={{
        margin: '0 0 18px',
        color: '#000000',
        fontSize: '28px',
        fontWeight: '800',
        letterSpacing: '-0.6px',
        lineHeight: '1.1',
      }}>
        Zip-code view
      </h2>
      <div style={{
        minHeight: '380px',
        background: '#f8fafc',
        border: '2px dashed #DBE2E9',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '32px 20px',
        gap: '16px',
      }}>
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" fill="none" stroke="#004DE1" strokeWidth="2" />
          <path d="M8 28h56M8 48h56M28 8v56M48 8v56" stroke="#DBE2E9" strokeWidth="2" />
          <circle cx="40" cy="32" r="6" fill="#FF8200" />
        </svg>
        <div>
          <div style={{ color: '#000000', fontSize: '18px', fontWeight: '800', marginBottom: '8px' }}>
            {loaded ? `${markets.length} zip codes loaded` : 'Map coming'}
          </div>
          <p style={{ margin: 0, color: '#4b5563', fontSize: '15px', lineHeight: '1.5', maxWidth: '420px' }}>
            {loaded
              ? 'Polygon rendering is not connected yet. Zip-code boundaries will draw here.'
              : 'Zip-code polygons will render here. Filled territories, open territories, and hire locations share this map.'}
          </p>
        </div>
      </div>
    </section>
  );
}
