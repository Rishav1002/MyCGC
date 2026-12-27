import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My CGC - Sign In',
  openGraph: {
    title: 'My CGC',
    siteName: 'My CGC',
    type: 'website',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'My CGC',
  },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
