import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My CGC - Sign In',
  description: 'A faster and cleaner UI built on top of the CGC University, Mohali ERP Portal.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
