'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, brand, client, messages, type Actor, type Locale } from '@darb/shared';

export const api = client('/api');
export const pick = (locale: Locale, ar: string, en: string) => locale === 'ar' ? ar : en;
export const form = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return new FormData(event.currentTarget);
};
export const value = (data: FormData, name: string) => String(data.get(name) ?? '');

const errors: Record<string, [string, string]> = {
  subscription_changed: ['تغيّر تاريخ الاشتراك. حدّث القائمة قبل التجديد.', 'The subscription changed. Refresh the roster before renewing.'],
  sign_in_required: ['سجّل دخولك حتى تكمّل.', 'Sign in to continue.'],
  invalid_credentials: ['بيانات الدخول غير صحيحة.', 'The sign-in details are incorrect.'],
  mfa_required: ['أدخل رمز المصادقة من تطبيقك.', 'Enter the code from your authenticator.'],
  invalid_code: ['الرمز غير صالح أو منتهي.', 'The code is invalid or expired.'],
  verification_required: ['فعّل بريدك أو رقم الموبايل حتى تكمّل.', 'Verify your email or mobile number to continue.'],
  privileged_access_required: ['يتطلب الدخول صلاحية إدارية ومصادقة متعددة العوامل.', 'Administrative permission and MFA are required.'],
  invalid_input: ['تأكد من الحقول المطلوبة وحاول مجدداً.', 'Check the required fields and try again.'],
  seat_unavailable: ['هذا المقعد انحجز. اختار مقعد ثاني.', 'This seat has been taken. Choose another seat.'],
  hold_unavailable: ['انتهى الحجز المؤقت.', 'The seat hold has expired.'],
  cancellation_unavailable: ['ما تقدر تلغي هالحجز هسه.', 'This booking can no longer be cancelled.'],
  group_full: ['الكروب ممتلئ هسه.', 'This group is full.'],
  publish_requirements_unmet: ['تحقق من اعتماد المشغّل والمركبة والسائق ووقت الرحلة وطريقة الدفع.', 'Check operator, vehicle and driver approval, departure time and payment settings.'],
  verification_document_required: ['ارفع مستنداً سارياً قبل طلب التحقق.', 'Upload a current document before requesting verification.'],
  email_unavailable: ['خدمة البريد غير متاحة حالياً.', 'Email delivery is currently unavailable.'],
  sms_unavailable: ['خدمة الرسائل غير متاحة حالياً.', 'SMS delivery is currently unavailable.'],
  storage_unavailable: ['رفع المستندات غير متاح حالياً.', 'Document storage is currently unavailable.'],
  api_unavailable: ['تعذّر الاتصال. جرّب مرة ثانية.', 'Couldn’t connect. Please try again.'],
  origin_mismatch: ['افتح التطبيق من عنوانه المعتمد وحاول مرة ثانية.', 'Open the app at its configured address and try again.'],
  rate_limited: ['محاولات كثيرة. انتظر وحاول مرة ثانية.', 'Too many attempts. Wait and try again.'],
};

export function describe(error: unknown, locale: Locale) {
  const pair = error instanceof ApiError ? errors[error.code] : undefined;
  return pair ? pair[locale === 'ar' ? 0 : 1] : error instanceof TypeError ? messages[locale].unavailable : messages[locale].failed;
}

export function useActions(locale: Locale) {
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<unknown>, success?: string) {
    setError(''); setStatus(''); setBusy(true);
    try { await work(); if (success) setStatus(success); }
    catch (cause) { setError(describe(cause, locale)); }
    finally { setBusy(false); }
  }
  return { run, busy, error, status };
}

export function Notice({ error, status, busy, locale }: { error?: string; status?: string; busy?: boolean; locale: Locale }) {
  return <>{error && <p className="notice error" role="alert">{error}</p>}
    {status && <p className="notice" role="status">{status}</p>}
    {busy && <p className="notice" role="status">{messages[locale].loading}</p>}</>;
}

export function useActor() {
  const [actor, setActor] = useState<Actor | null>();
  useEffect(() => { api<Actor>('auth/me').then(setActor, () => setActor(null)); }, []);
  return { actor, setActor, refresh: async () => setActor(await api<Actor>('auth/me')) };
}

export function Shell({ locale, view, portal, children }: {
  locale: Locale; view: string[]; portal?: 'operator' | 'admin'; children: ReactNode;
}) {
  const text = messages[locale];
  const base = `/${locale}`;
  const nav = [['', text.home], ['trips', text.trips], ['groups', text.groups], ['tickets', text.tickets], ['profile', text.profile]];
  return <div className={portal ? `portal-site portal-${portal}` : undefined}><a className="skip" href="#main">{pick(locale, 'انتقل للمحتوى', 'Skip to content')}</a>
    <header className="top"><div className="top-inner">
      <a className="brand" href={base}><img src={brand.logo} width="40" height="40" alt="" />
        <span>{brand[locale]}</span></a>
      {portal ? <span className="portal-label">{text[portal]}</span> : <nav aria-label={pick(locale, 'القائمة الرئيسية', 'Main navigation')}>
        {nav.map(([href, label]) => <a key={href} href={href ? `${base}/${href}` : base}
          aria-current={(view[0] ?? '') === href ? 'page' : undefined}>{label}</a>)}
      </nav>}
      <a className="language" href={`/${locale === 'ar' ? 'en' : 'ar'}${view.length ? '/' + view.map(encodeURIComponent).join('/') : ''}`}
        lang={locale === 'ar' ? 'en' : 'ar'}>{text.language}</a>
    </div></header>
    <main id="main">{children}</main>
    <footer><div><span className="wordmark">{brand[locale]}</span><span>{pick(locale, 'رحلات الباص في العراق', 'Bus travel in Iraq')}</span>
      {!portal && <a href={`${base}/android`}>{pick(locale, 'تطبيق أندرويد', 'Android app')}</a>}</div></footer>
  </div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

export function downloadCsv<T>(name: string, rows: T[], values: (row: T) => unknown[]) {
  const cell = (item: unknown) => {
    const raw = String(item ?? '');
    return '"' + (/^\s*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw).replaceAll('"', '""') + '"';
  };
  const url = URL.createObjectURL(new Blob(['\uFEFF', rows.map(row => values(row).map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.download = name; link.href = url; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
