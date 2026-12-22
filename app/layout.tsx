import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Feed on-call', template: '%s | Feed on-call' }, robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function LayoutRaiz({ children }: { children: ReactNode }) {
  // Dinâmico, para o Next aplicar o nonce da CSP às próprias tags.
  await connection();
  const tema = (await cookies()).get('feed-on-call-tema')?.value;
  return <html lang="pt-BR" data-densidade="compacta" data-tema={tema === 'claro' || tema === 'escuro' ? tema : undefined}><body>{children}</body></html>;
}
