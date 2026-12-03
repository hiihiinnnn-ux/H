import { brand } from '@darb/shared';
import { notFound } from 'next/navigation';
import { approvedAndroidRelease } from '../../../lib/android-release';

export const dynamic = 'force-dynamic';

export default async function AndroidPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const ar = locale === 'ar';
  const artifact = approvedAndroidRelease(process.env.DARB_ANDROID_RELEASE);
  return (
    <main>
      <section className="panel">
        <a href={`/${locale}`}>{brand.name}</a>
        <h1>{ar ? 'تطبيق درب لأندرويد' : 'DARB for Android'}</h1>
        {artifact ? <>
          <p>{ar ? 'الإصدار' : 'Version'} <bdi>{artifact.version}</bdi></p>
          <a className="button primary" href={artifact.url}>{ar ? 'تنزيل التطبيق (APK)' : 'Download Android APK'}</a>
          <dl>
            <dt>{ar ? 'بصمة الملف' : 'APK checksum'} (SHA-256)</dt>
            <dd><code dir="ltr" style={{ overflowWrap: 'anywhere' }}>{artifact.sha256}</code></dd>
            <dt>{ar ? 'بصمة شهادة التوقيع' : 'Signing certificate fingerprint'} (SHA-256)</dt>
            <dd><code dir="ltr" style={{ overflowWrap: 'anywhere' }}>{artifact.signingSha256}</code></dd>
          </dl>
        </> : <p>{ar ? 'ماكو إصدار أندرويد متاح للتنزيل حالياً.' : 'An Android download is currently unavailable.'}</p>}
        <p><a href={ar ? '/en/android' : '/ar/android'} lang={ar ? 'en' : 'ar'}>{ar ? 'English' : 'العربية'}</a></p>
      </section>
    </main>
  );
}
