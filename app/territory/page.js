import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import TerritoryPlanner from './components/TerritoryPlanner';
import { TERRITORY_COOKIE, verifyTerritorySession } from '../../lib/territory/session.mjs';

export const metadata = {
  title: 'Territory Planner',
};

export default async function TerritoryPage() {
  const token = cookies().get(TERRITORY_COOKIE)?.value;
  const session = await verifyTerritorySession(token);
  if (!session) redirect('/territory/login');
  return <TerritoryPlanner username={session.username} />;
}
