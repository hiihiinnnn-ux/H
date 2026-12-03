import { Passenger } from '@darb/ui-web';
import { notFound } from 'next/navigation';
import { approvedAndroidRelease } from '../../../lib/android-release';
import { applicationLinks } from '../../../lib/application-links';

export const dynamic = 'force-dynamic';

export default async function Page({params}: {params: Promise<{locale:string;view?:string[]}>}) {
  const { locale, view = [] } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const release = approvedAndroidRelease(process.env.DARB_ANDROID_RELEASE);
  return <Passenger locale={locale} view={view} links={applicationLinks()}
    release={release && { url: release.url, version: release.version, screenshot: release.screenshots?.[locale] }} />;
}
