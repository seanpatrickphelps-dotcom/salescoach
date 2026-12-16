export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Territory Planner',
  description: 'Private territory planning for College Works Painting.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function TerritoryLayout({ children }) {
  return (
    <>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" />
      <style>{'body{margin:0}'}</style>
      {children}
    </>
  );
}
