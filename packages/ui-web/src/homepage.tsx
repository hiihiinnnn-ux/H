'use client';

import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { brand, currency, messages, type Group, type Locale } from '@darb/shared';
import { api, Empty, Notice, pick, useActions } from './common';
import { Shield, type PassengerLinks } from './passenger-shell';

export type Release = { url: string; version: string; screenshot?: string };

export function HomeSections({ locale, links, release, authenticated, pilot }: {
  locale: Locale; links: PassengerLinks; release: Release | null; authenticated: boolean; pilot: ReactNode;
}) {
  const t = messages[locale];
  const l = (ar: string, en: string) => pick(locale, ar, en);
  const a = useActions(locale);
  const [groups, setGroups] = useState<Group[]>();
  const [qr, setQr] = useState('');
  const base = `/${locale}`;
  const download = `${base}/android`;
  const loadGroups = () => a.run(async () => setGroups(await api('groups')));
  useEffect(() => { void loadGroups(); }, [authenticated]);
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(`${links.passenger}${download}`, { width: 240, margin: 2 }).then(image => {
      if (active) setQr(image);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [links.passenger, download]);
  return <div className="home-sections">
    <section className="home-section" aria-labelledby="home-groups">
      <div className="heading"><h2 id="home-groups">{t.groups}</h2><a href={`${base}/groups`} className="text-link">{l('شوف كل الكروبات', 'Browse all groups')}</a></div>
      <Notice {...a} locale={locale} />
      {a.error && <button className="quiet" onClick={() => void loadGroups()}>{t.retry}</button>}
      {groups?.length === 0 && <Empty>{t.noGroups}</Empty>}
      <div className="home-group-grid">{groups?.slice(0, 3).map(group => <article className="card home-group" key={group.id}>
        <div><h3>{group.name}</h3><p className="muted">{group.operator}</p></div>
        <p><strong>{currency(group.fare_iqd,locale)}</strong> / {group.period_days} {l('يوم', 'days')}</p>
        <a href={`${base}/groups#group-${group.id}`} className="text-link">{t.share}</a>
      </article>)}</div>
    </section>
    {pilot}
    <section className="home-section home-owner" aria-labelledby="home-owner">
      <div><h2 id="home-owner">{l('عندك باص؟ خلي شغلك أسهل ويا درب.', 'Own a bus? Make the day easier with DARB.')}</h2>
        <p>{l('نظّم رحلاتك، حجوزاتك، ركابك وكروبات النقل من مكان واحد.', 'Manage trips, bookings, passengers and transport groups in one place.')}</p></div>
      <div className="actions"><a className="button" href={`${links.operator}${base}`}>{l('دخول أصحاب الباصات', 'Operator Login')}</a>
        <a className="button quiet" href={`${links.operator}${base}/register`}>{l('التسجيل كصاحب باص', 'Register as a bus owner')}</a></div>
    </section>
    <section className="home-section home-android" aria-labelledby="home-android">
      <div className="home-android-copy"><img src={brand.logo} width="56" height="56" alt="" />
        <h2 id="home-android">{l('درب، دائماً وياك.', 'DARB, always with you.')}</h2>
        <p>{l('احجز رحلتك، تابع باصك، وانضم لكروبات النقل مباشرة من موبايلك.', 'Book a trip, follow your bus and join transport groups right from your phone.')}</p>
        {release && <p className="android-version">Android 7.0+ · <bdi>{release.version}</bdi></p>}
        <div className="actions">
          {release && <a className="button" href={release.url}>{l('حمّل تطبيق درب للأندرويد', 'Download DARB for Android')}</a>}
          <a className="button quiet" href={download}>{l('طريقة التثبيت', 'Installation instructions')}</a>
        </div>
      </div>
      <div className="android-media">
        {release?.screenshot && <img className="native-preview" src={release.screenshot} width="180" height="360" loading="lazy"
          alt={l('واجهة البحث في تطبيق درب للأندرويد', 'Trip search in the DARB Android app')} />}
        {qr && <figure className="home-qr"><a href={download} aria-label={l('صفحة تنزيل تطبيق درب', 'DARB download page')}>
          <img src={qr} width="116" height="116" alt="" /></a>
          <figcaption>{l('امسح الرمز بموبايلك', 'Scan with your phone')}</figcaption>
        </figure>}
      </div>
    </section>
    <section className="home-admin" aria-labelledby="home-admin"><span className="shield-mark"><Shield /></span>
      <div><h2 id="home-admin">{l('الإدارة والرقابة', 'Administration and oversight')}</h2>
        <p>{l('للمستخدمين الإداريين المخوّلين.', 'For authorized administration users.')}</p></div>
      <a className="button quiet" href={`${links.admin}${base}`}>{l('دخول الإدارة', 'Administration Login')}</a>
    </section>
  </div>;
}
