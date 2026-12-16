export default function robots() {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/territory', '/api/territory'],
    },
  };
}
