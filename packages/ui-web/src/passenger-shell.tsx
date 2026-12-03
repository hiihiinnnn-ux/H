'use client';

import { useRef, type ReactNode } from 'react';
import { brand, messages, type Actor, type Locale } from '@darb/shared';
import { api, Notice, pick, useActions, useActor } from './common';

export type PassengerLinks = { passenger: string; operator: string; admin: string };

export function AndroidPageShell({ locale, links, children }: { locale: Locale; links: PassengerLinks; children: ReactNode }) {
  const { actor, setActor } = useActor();
  return <PassengerShell locale={locale} view={['android']} links={links} actor={actor} onActor={setActor}>{children}</PassengerShell>;
}

export function Shield() {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
    <path d="M12 22s7-3.2 7-10V5l-7-3-7 3v7c0 6.8 7 10 7 10Z" /><path d="m9 12 2 2 4-4" />
  </svg>;
}

export function PassengerShell({ locale, view, links, actor, onActor, children }: {
  locale: Locale; view: string[]; links: PassengerLinks; actor?: Actor | null;
  onActor: (actor: Actor | null) => void; children: ReactNode;
}) {
  const t = messages[locale];
  const a = useActions(locale);
  const nav = useRef<HTMLDetailsElement>(null);
  const account = useRef<HTMLDetailsElement>(null);
  const base = `/${locale}`;
  const l = (ar: string, en: string) => pick(locale, ar, en);
  const operatorLabel = l('دخول أصحاب الباصات', 'Operator Login');
  const adminLabel = l('دخول الإدارة', 'Administration Login');
  const download = l('تحميل التطبيق', 'Download App');
  const localeSwitch = `/${locale === 'ar' ? 'en' : 'ar'}${view.length ? '/' + view.map(encodeURIComponent).join('/') : ''}`;
  const closeOnEscape = (event: React.KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== 'Escape' || !event.currentTarget.open) return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary')?.focus();
  };
  const navLinks = <>
    <a href={base} aria-current={!view.length ? 'page' : undefined}>{t.home}</a>
    <a href={`${base}#trip-search`}>{l('الرحلات', 'Trips')}</a>
    <a href={`${base}/groups`} aria-current={view[0] === 'groups' ? 'page' : undefined}>{t.groups}</a>
    <a href={`${base}/android`} aria-current={view[0] === 'android' ? 'page' : undefined}>{download}</a>
    <a href={`${links.operator}${base}`}>{operatorLabel}</a>
    <a href={`${links.admin}${base}`}><Shield />{adminLabel}</a>
  </>;
  return <div className="passenger-site">
    <a className="skip" href="#main">{l('انتقل للمحتوى', 'Skip to content')}</a>
    <header className="top passenger-top"><div className="top-inner">
      <a className="brand" href={base}><img src={brand.logo} width="42" height="42" alt="" /><span>{brand[locale]}</span></a>
      <nav className="desktop-nav" aria-label={l('القائمة الرئيسية', 'Main navigation')}>{navLinks}</nav>
      <div className="header-actions">
        <a className="language" href={localeSwitch} lang={locale === 'ar' ? 'en' : 'ar'}>{t.language}</a>
        <details className="header-menu account-menu" ref={account} onKeyDown={closeOnEscape}>
          <summary className="button">{actor ? t.profile : t.signIn}<span aria-hidden="true">⌄</span></summary>
          <div className="header-popover">
            {actor ? <>
              <strong className="menu-name">{actor.displayName}</strong>
              <a href={`${base}/profile`}>{t.profile}</a>
              <a href={`${base}/trips`}>{t.trips}</a>
              <a href={`${base}/tickets`}>{l('تذاكري', 'My tickets')}</a>
              <a href={`${base}/groups/mine`}>{l('كروباتي', 'My groups')}</a>
              <a href={`${base}/profile#settings`}>{l('الإعدادات', 'Settings')}</a>
              <button className="quiet" disabled={a.busy} onClick={() => void a.run(async () => {
                await api('auth/logout', 'POST');
                onActor(null);
                if (account.current) account.current.open = false;
              })}>{t.signOut}</button>
              <Notice {...a} locale={locale} />
            </> : <>
              <a href={`${base}/profile`}>{t.signIn}</a>
              <a href={`${base}/profile/register`}>{t.register}</a>
              <a href={`${base}/profile/recover`}>{l('استعادة كلمة المرور', 'Reset password')}</a>
            </>}
          </div>
        </details>
        <details className="header-menu mobile-nav" ref={nav} onKeyDown={closeOnEscape}>
          <summary className="menu-toggle" aria-label={l('القائمة', 'Menu')}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
          </summary>
          <nav className="header-popover" aria-label={l('القائمة الرئيسية', 'Main navigation')}
            onClick={event => { if ((event.target as HTMLElement).closest('a') && nav.current) nav.current.open = false; }}>{navLinks}</nav>
        </details>
      </div>
    </div></header>
    <main id="main">{children}</main>
    <footer className="passenger-footer"><div>
      <a className="brand" href={base}><img src={brand.logo} width="36" height="36" alt="" />{brand[locale]}</a>
      <span>{l('رحلات الباص في العراق', 'Bus travel in Iraq')}</span>
      <a href={`${base}/android`}>{l('تطبيق أندرويد', 'Android app')}</a>
      <a href={`${links.operator}${base}`}>{operatorLabel}</a>
      <a href={`${links.admin}${base}`}>{adminLabel}</a>
    </div></footer>
  </div>;
}
