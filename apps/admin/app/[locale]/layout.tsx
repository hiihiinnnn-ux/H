import type { ReactNode } from 'react';
import { brand, direction } from '@darb/shared';
import { notFound } from 'next/navigation';
import '@darb/ui-web/styles.css';

export const metadata = { title: 'DARB | Administration', icons: { icon: '/icon.png' } };
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{locale:string}> }) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  return <html lang={locale} dir={direction(locale)}><body style={{ fontFamily: brand.typography.web }}>{children}</body></html>;
}
