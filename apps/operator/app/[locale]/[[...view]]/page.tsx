import { OperatorPortal } from '@darb/ui-web';
import { notFound } from 'next/navigation';

export default async function Page({params}: {params: Promise<{locale:string;view?:string[]}>}) {
  const { locale, view = [] } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  return <OperatorPortal locale={locale} view={view} />;
}
