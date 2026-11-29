import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'My CGC',
    short_name: 'My CGC',
    description: 'Structured Student Dashboard with an improved UI.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0B0E16',
    theme_color: '#F08A38',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
