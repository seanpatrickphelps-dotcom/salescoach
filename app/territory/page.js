import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import TerritoryPlanner from './components/TerritoryPlanner';
import { TERRITORY_COOKIE, verifyTerritorySession } from '../../lib/territory/session.mjs';
import { allowedStatesFor, ScopeConfigError } from '../../lib/territory/scope.mjs';

export const metadata = {
  title: 'Territory Planner',
};

export default async function TerritoryPage() {
  const token = cookies().get(TERRITORY_COOKIE)?.value;
  const session = await verifyTerritorySession(token);
  if (!session) redirect('/territory/login');
  let allowedStates = null;
  try {
    allowedStates = allowedStatesFor(session.username);
  } catch (err) {
    if (err instanceof ScopeConfigError) {
      return (
        <main className="tp-screen">
          <article>
            <p className="tp-kicker">Territory planner</p>
            <h1>Access is not configured</h1>
            <p>{err.message}</p>
          </article>
        </main>
      );
    }
    throw err;
  }
  return <TerritoryPlanner username={session.username} allowedStates={allowedStates} />;
}
