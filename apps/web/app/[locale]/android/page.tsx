import { brand } from '@darb/shared';
import { AndroidPageShell } from '@darb/ui-web';
import { notFound } from 'next/navigation';
import { approvedAndroidRelease } from '../../../lib/android-release';
import { applicationLinks } from '../../../lib/application-links';

export const dynamic = 'force-dynamic';

export default async function AndroidPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const ar = locale === 'ar';
  const artifact = approvedAndroidRelease(process.env.DARB_ANDROID_RELEASE);
  return (
    <AndroidPageShell locale={locale} links={applicationLinks()}>
      <section className="panel download-page">
        <img src={brand.logo} width="64" height="64" alt="" />
        <h1>{ar ? 'تطبيق درب لأندرويد' : 'DARB for Android'}</h1>
        {artifact ? <>
          <p>{ar ? 'الإصدار' : 'Version'} <bdi>{artifact.version}</bdi></p>
          <p dir="ltr">Android 7.0+</p>
          <a className="button primary" href={artifact.url}>{ar ? 'تنزيل التطبيق (APK)' : 'Download Android APK'}</a>
          <dl>
            <dt>{ar ? 'بصمة الملف' : 'APK checksum'} (SHA-256)</dt>
            <dd><code dir="ltr" style={{ overflowWrap: 'anywhere' }}>{artifact.sha256}</code></dd>
            <dt>{ar ? 'بصمة شهادة التوقيع' : 'Signing certificate fingerprint'} (SHA-256)</dt>
            <dd><code dir="ltr" style={{ overflowWrap: 'anywhere' }}>{artifact.signingSha256}</code></dd>
          </dl>
        </> : <p>{ar ? 'ماكو إصدار أندرويد متاح للتنزيل حالياً.' : 'An Android download is currently unavailable.'}</p>}
        {artifact && <section className="section" aria-labelledby="install-title">
          <h2 id="install-title">{ar ? 'طريقة التثبيت' : 'How to install'}</h2>
          <ol>
            <li>{ar ? 'نزّل ملف التطبيق (APK) على موبايلك وافتحه.' : 'Download the APK on your Android device and open it.'}</li>
            <li>{ar ? 'إذا طلب أندرويد إذن التثبيت، اسمح لهذا المصدر من الإعدادات وارجع كمّل التثبيت.' : 'If Android prompts you, allow installs from this source in Settings, then return to finish installing.'}</li>
            <li>{ar ? 'افتح تطبيق درب وسجّل الدخول. تقدر تلغي إذن التثبيت من الإعدادات بعدين.' : 'Open DARB and sign in. You can revoke the install permission in Settings afterward.'}</li>
          </ol>
        </section>}
      </section>
    </AndroidPageShell>
  );
}
