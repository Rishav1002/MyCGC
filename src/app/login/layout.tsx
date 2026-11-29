import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My CGC - Sign In',
  description: 'Structured Student Dashboard with an improved UI.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
