import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Instrument_Sans, Syne } from 'next/font/google';
import { ServiceWorkerRegistrar } from '@/components/ServiceWorkerRegistrar';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  display: 'swap',
  variable: '--font-bricolage',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-instrument',
});

const syne = Syne({
  subsets: ['latin'],
  weight: ['800'],
  display: 'swap',
  variable: '--font-syne',
});

export const metadata: Metadata = {
  title: 'My CGC - Today',
  description: 'A faster and cleaner UI built on top of the CGC ERP Portal.',
  icons: {
    icon: [
      { url: '/icon.svg?v=2', type: 'image/svg+xml' },
      { url: '/icon-192.png?v=2', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png?v=2', type: 'image/png', sizes: '512x512' },
      { url: '/favicon.ico?v=2', sizes: 'any' },
    ],
    shortcut: ['/favicon.ico?v=2'],
    apple: [{ url: '/apple-touch-icon.png?v=2', sizes: '1024x1024', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'My CGC',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#EDF1F8' },
    { media: '(prefers-color-scheme: dark)', color: '#0B0E16' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`scroll-smooth ${bricolage.variable} ${instrument.variable} ${syne.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var raw=localStorage.getItem('my_cgc_settings_v1');var t=raw?JSON.parse(raw).theme:'auto';var dark=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var d=document.documentElement;d.classList.remove('dark','light');d.classList.add(dark?'dark':'light');var c=dark?'#0B0E16':'#EDF1F8';d.style.backgroundColor=c;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c);});}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
