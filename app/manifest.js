export default function manifest() {
  return {
    name: 'CollegePapers',
    short_name: 'CollegePapers',
    description: 'Real exam papers. Zero clutter. Previous year question papers collected by students, for students.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#005daa',
    icons: [
      {
        src: '/brand/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/brand/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/brand/logo_symbol.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
