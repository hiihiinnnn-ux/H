'use client';

import { useState } from 'react';
import { ApiError, dateTime, messages, type Actor, type Locale } from '@darb/shared';
import { api, Empty, Field, form, Notice, pick, useActions, value } from './common';

type Device = { id: string; device_name: string; created_at: string; expires_at: string };
export type AccountMode = 'login' | 'register' | 'recover';
export function Account({ locale, actor, onActor, privileged = false, allowRegister = true, initialMode = 'login' }: {
  locale: Locale; actor: Actor | null | undefined; onActor: (actor: Actor | null) => void;
  privileged?: boolean; allowRegister?: boolean; initialMode?: AccountMode;
}) {
  const t = messages[locale];
  const a = useActions(locale);
  const [mode, setMode] = useState<AccountMode>(!allowRegister && initialMode === 'register' ? 'login' : initialMode);
  const [showMfa, setShowMfa] = useState(privileged);
  const [devices, setDevices] = useState<Device[]>();
  const [enrollment, setEnrollment] = useState<{ secret: string; enrollment: string }>();
  const refreshed = async () => onActor(await api<Actor>('auth/me'));
  const done = pick(locale, 'تم حفظ التغيير.', 'Changes saved.');
  if (actor === undefined) return <Notice busy locale={locale} />;
  if (!actor) return <section className="panel form-panel" aria-labelledby="account-title">
    <h1 id="account-title">{mode === 'login' ? t.signIn : mode === 'register' ? t.register : t.recovery}</h1>
    <div className="actions">
      <button className="quiet" onClick={() => setMode('login')}>{t.signIn}</button>
      {allowRegister && <button className="quiet" onClick={() => setMode('register')}>{t.register}</button>}
      <button className="quiet" onClick={() => setMode('recover')}>{t.recovery}</button>
    </div>
    <Notice {...a} locale={locale} />
    {mode === 'recover' ? <>
      <form onSubmit={event => { const data = form(event); void a.run(() => api('auth/recover','POST',{ email: value(data,'email') }),
        pick(locale, 'إذا البريد مسجل، يوصلك رمز الاسترجاع.', 'If the email is registered, you’ll receive a recovery code.')); }}>
        <Field label={t.email}><input name="email" type="email" autoComplete="email" required /></Field><button>{t.send}</button>
      </form>
      <form onSubmit={event => { const data = form(event); void a.run(async () => {
        await api('auth/reset','POST',{ token: value(data,'token'), password: value(data,'password') }); setMode('login');
      }, done); }}>
        <Field label={t.code}><input name="token" dir="ltr" required maxLength={43} /></Field>
        <Field label={t.newPassword}><input type="password" name="password" minLength={12} autoComplete="new-password" required /></Field>
        <button>{t.save}</button>
      </form>
    </> : <form key={mode} onSubmit={event => { const data = form(event); void a.run(async () => {
      try {
        const received = await api<Actor>(`auth/${mode}`, 'POST', {
          email: value(data,'email'), password: value(data,'password'), code: value(data,'code') || undefined,
          displayName: value(data,'displayName') || undefined, device: 'DARB web browser',
        });
        onActor(received);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'mfa_required') setShowMfa(true);
        throw error;
      }
    }); }}>
      {mode === 'register' && <Field label={t.name}><input name="displayName" autoComplete="name" required maxLength={120} /></Field>}
      <Field label={t.email}><input name="email" type="email" dir="ltr" autoComplete="email" required /></Field>
      <Field label={t.password}><input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        minLength={mode === 'register' ? 12 : 1} maxLength={128} required /></Field>
      {mode === 'login' && showMfa && <Field label={t.code}><input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></Field>}
      <button disabled={a.busy}>{mode === 'login' ? t.signIn : t.register}</button>
    </form>}
  </section>;
  return <section className="panel form-panel"><h1>{t.profile}</h1><p dir="ltr">{actor.email}</p>
    <Notice {...a} locale={locale} />
    <form onSubmit={event => { const data = form(event); void a.run(async () =>
      onActor(await api<Actor>('auth/me', 'PATCH', { displayName: value(data,'displayName') })), done); }}>
      <Field label={t.name}><input name="displayName" defaultValue={actor.displayName} required maxLength={120} /></Field><button>{t.save}</button>
    </form>
    {!actor.emailVerified && <details open><summary>{t.verifyEmail}</summary><form onSubmit={event => {
      const data = form(event); void a.run(async () => { await api('auth/email/verify','POST',{ token: value(data,'token') }); await refreshed(); }, done);
    }}><button type="button" className="quiet" onClick={() => void a.run(() => api('auth/email/send','POST'), t.send + ' ✓')}>{t.send}</button>
      <Field label={t.code}><input name="token" dir="ltr" required maxLength={43} /></Field><button>{t.verifyEmail}</button>
    </form></details>}
    <details><summary>{t.verifyPhone}</summary><form onSubmit={event => {
      const data = form(event);
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const confirm = submitter?.getAttribute('value') === 'verify';
      void a.run(async () => {
        await api(`auth/phone/${confirm ? 'verify' : 'send'}`,'POST',{ phone: value(data,'phone'), code: value(data,'code') || undefined });
        if (confirm) await refreshed();
      }, done);
    }}><Field label={t.phone}><input name="phone" type="tel" defaultValue={actor.phone ?? ''} required dir="ltr" /></Field>
      <button className="quiet" value="send">{t.send}</button>
      <Field label={t.code}><input name="code" inputMode="numeric" maxLength={6} /></Field><button value="verify">{t.verifyPhone}</button>
    </form></details>
    {!actor.mfa && <details><summary>{pick(locale,'المصادقة متعددة العوامل','Multi-factor authentication')}</summary>
      <form onSubmit={event => { const data = form(event); void a.run(async () => setEnrollment(await api('auth/mfa/enroll','POST',
        { password: value(data,'password') }))); }}>
        <Field label={t.password}><input name="password" type="password" required /></Field><button>{pick(locale,'تهيئة المصادقة','Set up authenticator')}</button>
      </form>
      {enrollment && <form onSubmit={event => { const data = form(event); void a.run(async () => {
        await api('auth/mfa/activate','POST',{ enrollment: enrollment.enrollment, code: value(data,'code') }); setEnrollment(undefined); await refreshed();
      }, done); }}><p>{pick(locale,'أدخل المفتاح اليدوي في تطبيق المصادقة.','Enter this setup key in your authenticator.')}</p>
        <code dir="ltr">{enrollment.secret}</code><Field label={t.code}><input name="code" inputMode="numeric" required maxLength={6} /></Field><button>{t.save}</button>
      </form>}
    </details>}
    <details onToggle={event => { if (event.currentTarget.open) void a.run(async () => setDevices(await api('auth/sessions'))); }}>
      <summary>{t.devices}</summary>
      {devices?.length ? <ul>{devices.map(device => <li key={device.id}>
        {device.device_name} · {dateTime(device.created_at, locale)} <button className="quiet" onClick={() => void a.run(async () => {
          await api(`auth/sessions/${device.id}`,'DELETE');
          if (device.id === actor.sessionId) onActor(null); else setDevices(await api('auth/sessions'));
        }, done)}>{t.signOut}</button>
      </li>)}</ul> : <Empty>{pick(locale, 'ماكو أجهزة أخرى.', 'No devices to show.')}</Empty>}
    </details>
    <button className="quiet" onClick={() => void a.run(async () => { await api('auth/logout','POST'); onActor(null); })}>{t.signOut}</button>
  </section>;
}
