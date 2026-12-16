import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import TerritoryMap from './components/TerritoryMap';
import { hirePreferences, territories, zipMarkets } from './data/markets';
import { TERRITORY_COOKIE, verifyTerritorySession } from '../../lib/territory/session.mjs';

const fontStack = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export const metadata = {
  title: 'Territory Planner',
};

function SummaryCard({ eyebrow, title, detail, color }) {
  return (
    <section style={{ background: 'white', padding: '20px', borderTop: `3px solid ${color}` }}>
      <div style={{
        fontSize: '10px',
        color: '#9ca3af',
        fontWeight: '800',
        letterSpacing: '1.5px',
        textTransform: 'uppercase',
        marginBottom: '8px',
      }}>
        {eyebrow}
      </div>
      <div style={{
        fontSize: '28px',
        fontWeight: '800',
        color,
        lineHeight: '1',
        letterSpacing: '-0.6px',
        marginBottom: '8px',
      }}>
        {title}
      </div>
      <div style={{ fontSize: '14px', color: '#4b5563', lineHeight: '1.45', fontWeight: '500' }}>
        {detail}
      </div>
    </section>
  );
}

export default async function TerritoryPage() {
  const token = cookies().get(TERRITORY_COOKIE)?.value;
  const session = await verifyTerritorySession(token);
  if (!session) redirect('/territory/login');

  const filled = territories.filter((territory) => territory.status === 'filled').length;
  const unfilled = territories.filter((territory) => territory.status === 'unfilled').length;

  return (
    <main style={{ minHeight: '100vh', background: '#f5f5f7', fontFamily: fontStack }}>
      <header style={{
        background: 'white',
        padding: '20px 24px',
        borderBottom: '1px solid #DBE2E9',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/cwp-logo.png" alt="College Works" style={{ width: '40px', height: '40px' }} />
          <div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: '#000', letterSpacing: '-0.3px' }}>
              Territory Planner
            </div>
            <div style={{
              fontSize: '11px',
              color: '#9ca3af',
              letterSpacing: '2px',
              textTransform: 'uppercase',
              fontWeight: '700',
            }}>
              College Works Painting
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '13px', color: '#4b5563', fontWeight: '600' }}>
            Signed in as <span style={{ color: '#004DE1' }}>{session.username}</span>
          </div>
          <form action="/api/territory/logout" method="POST">
            <button type="submit" style={{
              background: 'white',
              border: '2px solid #DBE2E9',
              color: '#6b7280',
              padding: '10px 18px',
              fontSize: '12px',
              fontWeight: '800',
              cursor: 'pointer',
              fontFamily: 'inherit',
              letterSpacing: '1px',
              textTransform: 'uppercase',
            }}>
              Log out
            </button>
          </form>
        </div>
      </header>

      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 64px' }}>
        <h1 style={{
          color: '#000000',
          fontSize: '44px',
          fontWeight: '800',
          letterSpacing: '-1.4px',
          lineHeight: '0.98',
          margin: '0 0 16px',
        }}>
          Territory Planner
        </h1>
        <p style={{
          color: '#1f2937',
          fontSize: '17px',
          lineHeight: '1.5',
          maxWidth: '640px',
          margin: '0 0 28px',
          fontWeight: '500',
        }}>
          The map and market data are coming. This is where zip-code markets, filled and unfilled territories, and hire location preferences will live.
        </p>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '16px',
        }}>
          <SummaryCard
            eyebrow="Zip markets"
            title={zipMarkets.length > 0 ? String(zipMarkets.length) : 'Coming soon'}
            detail={zipMarkets.length > 0
              ? 'Zip-code records loaded. The map will draw them next.'
              : 'No zip-code market records loaded yet.'}
            color="#004DE1"
          />
          <SummaryCard
            eyebrow="Territories"
            title={territories.length > 0 ? `${filled} filled` : 'Coming soon'}
            detail={territories.length > 0
              ? `${unfilled} unfilled. Coverage will show on the map.`
              : 'Filled and unfilled coverage is not loaded yet.'}
            color="#FF8200"
          />
          <SummaryCard
            eyebrow="Hire preferences"
            title={hirePreferences.length > 0 ? String(hirePreferences.length) : 'Coming soon'}
            detail={hirePreferences.length > 0
              ? 'Preferred hiring locations are loaded.'
              : 'Preferred hiring locations are not loaded yet.'}
            color="#00C65E"
          />
        </div>

        <TerritoryMap markets={zipMarkets} />

        <div style={{
          textAlign: 'center',
          color: '#9ca3af',
          fontSize: '11px',
          marginTop: '48px',
          letterSpacing: '3px',
          textTransform: 'uppercase',
          fontWeight: '700',
        }}>
          Success is in session.
        </div>
      </div>
    </main>
  );
}
