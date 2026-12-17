/** Discrete score fills. Built once and reused as MapLibre paint expressions. */
export const SCORE_TIERS = [
  { label: '<20', min: 0, color: '#EFF6FF', filled: '#F3F4F6' },
  { label: '20–39', min: 20, color: '#BFDBFE', filled: '#E5E7EB' },
  { label: '40–59', min: 40, color: '#60A5FA', filled: '#D1D5DB' },
  { label: '60–74', min: 60, color: '#2563EB', filled: '#9CA3AF' },
  { label: '75–89', min: 75, color: '#1D4ED8', filled: '#6B7280' },
  { label: '90+', min: 90, color: '#1E3A8A', filled: '#4B5563' },
];

function stepExpression(key) {
  const expression = ['step', ['to-number', ['get', 'score']], SCORE_TIERS[0][key]];
  for (const tier of SCORE_TIERS) {
    if (tier.min <= 0) continue;
    expression.push(tier.min, tier[key]);
  }
  return expression;
}

export function scoreFillExpression({ grayFilled = false } = {}) {
  const open = stepExpression('color');
  if (!grayFilled) return open;
  return ['case', ['==', ['get', 'status'], 'filled'], stepExpression('filled'), open];
}
