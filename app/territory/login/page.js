import LoginForm from './LoginForm';
import { sanitizeNext } from '../../../lib/territory/safeNext.mjs';

export const metadata = {
  title: 'Sign in · Territory Planner',
};

function one(value) {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

const ERRORS = {
  invalid: 'That username or password is incorrect.',
  unavailable: 'Territory access is unavailable. Sign-in is turned off until it is configured.',
};

export default function TerritoryLoginPage({ searchParams }) {
  const error = one(searchParams?.error);
  const nextPath = sanitizeNext(one(searchParams?.next));

  return (
    <LoginForm
      nextPath={nextPath}
      errorMessage={ERRORS[error] || ''}
    />
  );
}
