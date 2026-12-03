'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { baghdadDay, currency, dateTime, messages, type Locale, type PlatformRole } from '@darb/shared';
import { Account } from './account';
import { api, downloadCsv, Empty, Field, form, Notice, pick, Shell, useActions, useActor, value } from './common';

type Value = string | number | boolean | null;
type Row = Record<string, Value>;
type Organization = { id: string; name: string; status: string; roles: string[] };
type Dashboard = {
  organization: Organization; stops: Row[]; vehicles: Row[]; drivers: Row[]; routes: Row[]; trips: Row[];
  governorates: Row[];
  groups: Row[]; schedules: Row[]; payments: Row[]; complaints: Row[]; documents: Row[]; people: Row[]; reviews: Row[];
};
type AdminReview = { id: string; name: string; status: string; documents: { id:string;name:string;expires_at:string|null }[] };
type AdminData = {
  reviews: AdminReview[]; vehicles: Row[]; drivers: Row[]; complaints: Row[];
  incidents: Row[]; accounts: Row[]; operations: Row[]; payments: Row[]; logs: Row[];
};
const portalStatuses: Record<string, [string,string]> = {
  pending: ['قيد المراجعة','Pending'], verified: ['معتمد','Verified'], rejected: ['مرفوض','Rejected'],
  draft: ['مسودة','Draft'], published: ['منشور','Published'], active: ['نشط','Active'], completed: ['مكتمل','Completed'],
  cancelled: ['ملغى','Cancelled'], suspended: ['موقوف','Suspended'], open: ['مفتوح','Open'], resolved: ['تمت المعالجة','Resolved'],
  requested: ['طلب انضمام','Requested'], invited: ['دعوة معلقة','Invited'], removed: ['مزال','Removed'],
  confirmed: ['مؤكد','Confirmed'], paid: ['مدفوع','Paid'], hidden: ['مخفي','Hidden'],
};
const status = (locale: Locale, raw: Value | undefined) => portalStatuses[String(raw)]?.[locale === 'ar' ? 0 : 1] ?? String(raw ?? '');

function Rows({ rows, cols, locale }: { rows: Row[]; cols: [string,string][]; locale: Locale }) {
  if (!rows.length) return <Empty>{pick(locale,'لا توجد سجلات.','No records.')}</Empty>;
  return <div className="table"><table><thead><tr>{cols.map(([key,label]) => <th key={key} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={String(row.id ?? index)}>{cols.map(([key]) => <td key={key}>
      {key.endsWith('_at') && row[key] ? dateTime(String(row[key]),locale)
        : key.endsWith('status') ? status(locale,row[key]) : key === 'fare_iqd' ? currency(Number(row[key]),locale) : String(row[key] ?? '—')}
    </td>)}</tr>)}</tbody></table></div>;
}

function TripBoard({ rows, locale }: { rows: Row[]; locale: Locale }) {
  const [day, setDay] = useState('');
  const [state, setState] = useState('');
  const t = messages[locale];
  const l = (ar: string, en: string) => pick(locale, ar, en);
  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (!row.departure_at) continue;
    const key = baghdadDay(new Date(String(row.departure_at)));
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  const ordered = [...byDay].sort(([a], [b]) => a.localeCompare(b));
  const today = baghdadDay();
  const upcoming = ordered.filter(([date]) => date >= today);
  const days = upcoming.length ? upcoming.slice(0, 7) : ordered.slice(-7);
  const statuses = [...new Set(rows.map(row => String(row.status)))];
  const shown = rows.filter(row => (!state || row.status === state) &&
    (!day || (row.departure_at && baghdadDay(new Date(String(row.departure_at))) === day)));
  return <div className="trip-board">
    <div className="heading"><h3>{l('جدول الحجوزات','Booking calendar')}</h3>
      {(day || state) && <button type="button" className="quiet" onClick={() => { setDay(''); setState(''); }}>{l('عرض كل الرحلات','Show all trips')}</button>}</div>
    {!!days.length && <div className="calendar-days" role="group" aria-label={l('أيام الرحلات بتوقيت بغداد','Trip days in Baghdad time')}>
      {days.map(([date, count]) => <button className={date === day ? 'selected' : 'quiet'} type="button" key={date}
        aria-pressed={date === day} onClick={() => setDay(date === day ? '' : date)}>
        <bdi>{date}</bdi><small>{count} {l('رحلة','trips')}</small></button>)}
    </div>}
    <div className="form-grid">
      <Field label={l('تاريخ الانطلاق','Departure date')}><input type="date" value={day} onChange={event => setDay(event.target.value)} /></Field>
      <Field label={l('حالة الرحلة','Trip status')}><select value={state} onChange={event => setState(event.target.value)}>
        <option value="">{l('كل الحالات','All statuses')}</option>
        {statuses.map(item => <option key={item} value={item}>{status(locale,item)}</option>)}
      </select></Field>
    </div>
    <Rows rows={shown} cols={[[ 'name',l('المسار','Route') ],['departure_at',t.departure],['status',l('الحالة','Status')],['reservations',l('الحجوزات','Reservations')]]} locale={locale} />
  </div>;
}

function Select({ name, items, field, placeholder, optional }: {
  name: string; items: Row[]; field: string; placeholder: string; optional?: boolean;
}) {
  return <select name={name} defaultValue="" required={!optional}><option value="">{placeholder}</option>
    {items.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row[field])}</option>)}</select>;
}

export function OperatorPortal({ locale, view }: { locale: Locale; view: string[] }) {
  const t = messages[locale]; const { actor, setActor } = useActor(); const a = useActions(locale);
  const [orgs, setOrgs] = useState<Organization[]>();
  const [invitations, setInvitations] = useState<{ id:string; role:string; name:string }[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [showAccount, setShowAccount] = useState(false);
  const load = async () => {
    setOrgs(await api('operator/organizations'));
    setInvitations(await api('operator/invitations'));
  };
  useEffect(() => { if (actor?.emailVerified || actor?.phoneVerified) void a.run(load); }, [actor?.id, actor?.emailVerified, actor?.phoneVerified]);
  const open = async (id: string) => setDashboard(await api(`operator/organizations/${id}`));
  const onboarding = view[0] === 'register';
  return <Shell locale={locale} view={view} portal="operator">
    {!actor ? <Account locale={locale} actor={actor} onActor={setActor} initialMode={onboarding ? 'register' : 'login'} /> : <>
      <section className="section"><div className="heading"><h1>{t.operator}</h1><div className="actions">
        <button className="quiet" onClick={() => setShowAccount(!showAccount)}>{t.profile}</button>
        <button className="quiet" onClick={() => void a.run(load)}>{t.refresh}</button></div></div>
        {(showAccount || (onboarding && !(actor.emailVerified || actor.phoneVerified))) && <Account locale={locale} actor={actor} onActor={updated => { if (!updated) { setOrgs(undefined); setDashboard(undefined); } setActor(updated); }} />}
        <Notice {...a} locale={locale} />
        {!(actor.emailVerified || actor.phoneVerified) && <Empty>{pick(locale,'فعّل بريدك أو رقمك من صفحة الحساب للمتابعة.','Verify your email or mobile number from your profile to continue.')}</Empty>}
        {invitations.map(invite => <div className="card" key={invite.id}>{invite.name} · {invite.role}
          <button onClick={() => void a.run(async () => { await api(`operator/invitations/${invite.id}/accept`,'POST'); await load(); })}>
            {pick(locale,'قبول الدعوة','Accept invitation')}</button></div>)}
        <details open={onboarding || undefined}><summary>{pick(locale,'تسجيل مشغّل نقل','Register an operator')}</summary>
          <form className="form-grid" onSubmit={event => { const data = form(event); void a.run(async () => {
            const created = await api<{id:string}>('operator/organizations','POST',{ name: value(data,'name'), kind: value(data,'kind') });
            await load(); await open(created.id);
          }); }}><Field label={t.name}><input name="name" required minLength={2} maxLength={120} /></Field>
            <Field label={pick(locale,'نوع المشغّل','Operator type')}><select name="kind">
              <option value="individual">{pick(locale,'مالك باص','Bus owner')}</option><option value="company">{pick(locale,'شركة نقل','Transport company')}</option>
            </select></Field><button>{t.register}</button></form>
        </details>
        {orgs?.length === 0 && <Empty>{pick(locale,'لا توجد مؤسسات مرتبطة بحسابك.','No organizations are linked to your account.')}</Empty>}
        <div className="actions">{orgs?.map(org => <button key={org.id} className={dashboard?.organization.id === org.id ? 'selected' : 'quiet'}
          onClick={() => void a.run(() => open(org.id))}>{org.name} · {status(locale,org.status)}</button>)}</div>
      </section>
      {dashboard && <OperatorDashboard key={dashboard.organization.id} data={dashboard} locale={locale} reload={() => open(dashboard.organization.id)} />}
    </>}
  </Shell>;
}

function OperatorDashboard({ data, locale, reload }: { data: Dashboard; locale: Locale; reload: () => Promise<void> }) {
  const renewalKeys = useRef(new Map<string,string>());
  const t = messages[locale]; const a = useActions(locale);
  const path = `operator/organizations/${data.organization.id}`;
  const [layout, setLayout] = useState([1,2,3,4]);
  const [routeStops, setRouteStops] = useState([0,1]);
  const [roster, setRoster] = useState<{ id: string; members: Row[]; reports: Row[] }>();
  const l = (ar:string,en:string) => pick(locale,ar,en);
  const call = (resource: string, payload?: unknown) => a.run(async () => {
    await api(`${path}/${resource}`,'POST',payload); await reload();
  }, l('تم الحفظ.','Saved.'));
  const rosterLoad = async (id: string) => setRoster({ id, ...await api<{members:Row[];reports:Row[]}>(`${path}/groups/${id}`) });
  const field = (label: string, name: string, type = 'text') =>
    <Field label={label}><input name={name} type={type} required /></Field>;
  const fieldSelect = (label: string, name: string, items: Row[], nameField: string, optional = false) =>
    <Field label={label}><Select name={name} items={items} field={nameField} placeholder={l('اختار من القائمة','Select an option')} optional={optional} /></Field>;
  const sections: { title: string; body: ReactNode }[] = [
    { title: l('المستندات والتحقق','Documents and verification'), body: <>
      <form onSubmit={event => {
        const input = form(event); const file = input.get('file');
        if (!(file instanceof File)) return;
        void a.run(async () => {
          if (file.size > 3 * 1024 * 1024) throw new Error('file');
          const bytes = new Uint8Array(await file.arrayBuffer());
          let encoded = '';
          for (let i=0;i<bytes.length;i+=8192) encoded += String.fromCharCode(...bytes.subarray(i,i+8192));
          await api(`${path}/documents`,'POST',{ name:file.name, data:btoa(encoded), expiresOn:value(input,'expiresOn') || undefined }); await reload();
        }, l('تم رفع المستند.','Document uploaded.'));
      }}><Field label={l('ملف PNG أو JPEG حتى ٣ ميغابايت','PNG or JPEG up to 3 MB')}><input name="file" type="file" accept="image/png,image/jpeg" required /></Field>
        <Field label={l('تاريخ انتهاء المستند','Document expiry')}><input name="expiresOn" type="date" /></Field><button>{l('رفع المستند','Upload document')}</button></form>
      {data.documents.map(row => <p key={String(row.id)}><button className="quiet" onClick={() => void a.run(async () => {
        const result = await api<{url:string}>(`${path}/documents/${row.id}`); window.location.assign(result.url);
      })}>{String(row.source_name)}</button> {String(row.expires_at ?? '')}</p>)}
      <button className="quiet" onClick={() => void call('review')}>{l('طلب مراجعة','Request verification')}</button>
      <Rows rows={data.reviews} cols={[[ 'status',l('الحالة','Status') ],['reason',l('السبب','Reason')],['reviewed_at',l('تاريخ المراجعة','Reviewed')]]} locale={locale} />
    </> },
    { title: l('المحطات','Stops'), body: <>
      <form className="form-grid" onSubmit={event => { const f = form(event); void call('stops',{
        nameAr:value(f,'ar'), nameEn:value(f,'en'), kind:value(f,'kind'), governorateId:value(f,'governorate') || undefined,
        latitude:value(f,'lat') ? Number(value(f,'lat')) : undefined, longitude:value(f,'lon') ? Number(value(f,'lon')) : undefined,
      }); }}>
        {field(l('الاسم بالعربية','Arabic name'),'ar')}{field(l('الاسم بالإنجليزية','English name'),'en')}
        {fieldSelect(l('المحافظة','Governorate'),'governorate',data.governorates,locale==='ar'?'name_ar':'name_en',true)}
        <Field label={l('النوع','Type')}><select name="kind"><option value="stop">{l('نقطة توقف','Stop')}</option><option value="terminal">{l('محطة','Terminal')}</option></select></Field>
        <Field label={l('خط العرض','Latitude')}><input type="number" name="lat" min="-90" max="90" step="any" /></Field>
        <Field label={l('خط الطول','Longitude')}><input type="number" name="lon" min="-180" max="180" step="any" /></Field><button>{t.save}</button>
      </form><Rows rows={data.stops} cols={[[locale === 'ar' ? 'name_ar' : 'name_en',t.name],
        [locale === 'ar' ? 'governorate_ar' : 'governorate_en',l('المحافظة','Governorate')]]} locale={locale} />
    </> },
    { title: l('المركبات وتوزيع المقاعد','Vehicles and seat layouts'), body: <>
      <form onSubmit={event => { const f = form(event); void call('vehicles',{ label:value(f,'label'),plate:value(f,'plate'),
        seats:layout.map(key => ({ label:value(f,`seat${key}`),row:Number(value(f,`row${key}`)),column:Number(value(f,`column${key}`)) })) });
      }}><div className="form-grid">{field(l('المركبة','Vehicle'),'label')}{field(l('رقم اللوحة','Plate'),'plate')}</div>
        {layout.map((key,index) => <div className="form-grid" key={key}>
          <Field label={t.seat}><input name={`seat${key}`} defaultValue={String(index+1)} maxLength={12} required /></Field>
          <Field label={l('الصف','Row')}><input name={`row${key}`} type="number" defaultValue={Math.floor(index/4)+1} min="1" max="50" required /></Field>
          <Field label={l('العمود','Column')}><input name={`column${key}`} type="number" defaultValue={index%4+1} min="1" max="8" required /></Field>
          <button type="button" className="quiet" disabled={layout.length===1} onClick={() => setLayout(layout.filter(id=>id!==key))}>{l('إزالة','Remove')}</button>
        </div>)}
        <div className="actions"><button type="button" className="quiet" disabled={layout.length>=150} onClick={() =>
          setLayout([...layout, Math.max(...layout)+1])}>{l('إضافة مقعد','Add seat')}</button><button>{t.save}</button></div>
      </form><Rows rows={data.vehicles} cols={[[ 'label',t.name ],['plate',l('اللوحة','Plate')],['seats',t.seats],['verification_status',l('الحالة','Status')]]} locale={locale} />
    </> },
    { title: l('الفريق والسائقون','Team and drivers'), body: <>
      <form className="form-grid" onSubmit={event => { const f=form(event); void call('people',{email:value(f,'email'),role:value(f,'role')}); }}>
        {field(t.email,'email','email')}<Field label={l('الصلاحية','Role')}><select name="role">
          <option value="driver">{t.driver}</option><option value="manager">{l('مدير المشغّل','Operator manager')}</option></select></Field>
        <button>{l('إرسال دعوة','Send invitation')}</button></form>
      <Rows rows={data.people} cols={[[ 'display_name',t.name ],['role',l('الصلاحية','Role')]]} locale={locale} />
      <Rows rows={data.drivers} cols={[[ 'display_name',t.driver ],['verification_status',l('الحالة','Status')]]} locale={locale} />
    </> },
    { title: l('المسارات','Routes'), body: <>
      <form onSubmit={event => { const f=form(event); void call('routes',{name:value(f,'name'),stops:routeStops.map(key=>({
        stopId:value(f,`stop${key}`),offset:Number(value(f,`offset${key}`)),
      }))}); }}>{field(t.name,'name')}
        {routeStops.map((key,index) => <div className="form-grid" key={key}>
          {fieldSelect(l('المحطة','Stop'),`stop${key}`,data.stops,locale==='ar'?'name_ar':'name_en')}
          <Field label={l('دقائق بعد الانطلاق','Minutes after departure')}><input type="number" name={`offset${key}`} min="0" max="2880" defaultValue={index*30} required /></Field>
          <button type="button" className="quiet" disabled={routeStops.length===2} onClick={() => setRouteStops(routeStops.filter(item=>item!==key))}>{l('إزالة','Remove')}</button>
        </div>)}
        <div className="actions"><button type="button" className="quiet" disabled={routeStops.length>=50}
          onClick={()=>setRouteStops([...routeStops,Math.max(...routeStops)+1])}>{l('إضافة محطة','Add stop')}</button><button>{t.save}</button></div>
      </form><Rows rows={data.routes} cols={[[ 'name',t.name ]]} locale={locale} />
    </> },
  ];
  const tripFields = <>
    {fieldSelect(l('المسار','Route'),'routeId',data.routes,'name')}
    {fieldSelect(l('المركبة','Vehicle'),'vehicleId',data.vehicles,'label')}
    {fieldSelect(t.driver,'driverId',data.drivers,'display_name')}
    {fieldSelect(t.groups,'groupId',data.groups,'name',true)}
    <Field label={l('الأجرة بالدينار العراقي','Fare in IQD')}><input name="fareIqd" type="number" min="0" required /></Field>
    <Field label={t.payOnBoard}><input name="payOnBoard" type="checkbox" defaultChecked /></Field>
  </>;
  const tripPayload = (f:FormData) => ({
    routeId:value(f,'routeId'),vehicleId:value(f,'vehicleId'),driverId:value(f,'driverId'),
    groupId:value(f,'groupId') || undefined,fareIqd:Number(value(f,'fareIqd')),payOnBoard:f.has('payOnBoard'),
  });
  const destinations = [...sections.map(section => section.title), l('جدولة الرحلات','Trip scheduling'),
    l('الجداول المتكررة','Recurring schedules'), t.groups, l('التقارير والشكاوى','Reports and complaints')];
  return <section className="section"><header className="portal-banner"><div><h2>{data.organization.name}</h2>
    <p>{status(locale,data.organization.status)}</p></div></header><Notice {...a} locale={locale} />
    <div className="fleet-summary">{data.vehicles.map(vehicle => <article className="card" key={String(vehicle.id)}>
      <h3>{vehicle.label}</h3><p><bdi>{vehicle.plate}</bdi> · {vehicle.seats} {l('مقاعد','seats')}</p>
      <p className="muted">{status(locale,vehicle.verification_status)}</p>
    </article>)}</div>
    <div className="operator-workspace"><nav className="workspace-nav" aria-label={l('إدارة المشغّل','Operator workspace')}>
      {destinations.map((title,index) => <a key={title} href={`#operator-section-${index}`} onClick={() => {
        const panel = document.getElementById(`operator-section-${index}`);
        if (panel instanceof HTMLDetailsElement) panel.open = true;
      }}>{title}</a>)}
    </nav><div className="subgrid workspace-panels">{sections.map((section,index) => <details className="panel" key={section.title} id={`operator-section-${index}`}>
      <summary>{section.title}</summary>{section.body}</details>)}
      <details className="panel" id="operator-section-5"><summary>{l('جدولة الرحلات','Trip scheduling')}</summary>
        <form className="form-grid" onSubmit={event => { const f=form(event); void call('trips',{...tripPayload(f),
          departureAt: value(f,'departureAt') + ':00+03:00', cancelBeforeMinutes:Number(value(f,'cancel')),
        }); }}>{tripFields}{field(l('موعد الانطلاق بتوقيت بغداد','Departure in Baghdad time'),'departureAt','datetime-local')}
          <Field label={l('آخر مهلة للإلغاء بالدقائق','Cancellation cutoff in minutes')}><input type="number" name="cancel" defaultValue="60" min="0" max="10080" required /></Field>
          <button>{l('جدولة رحلة','Schedule trip')}</button></form>
        <TripBoard rows={data.trips} locale={locale} />
        {data.trips.filter(row=>row.status==='draft').map(row=><p key={String(row.id)}><button className="quiet" onClick={()=>void call(`trips/${row.id}/publish`)}>{l('نشر الرحلة','Publish trip')}</button>
          {' '}{row.name} · {dateTime(String(row.departure_at),locale)}</p>)}
      </details>
      <details className="panel" id="operator-section-6"><summary>{l('الجداول المتكررة','Recurring schedules')}</summary>
        <form className="form-grid" onSubmit={event=>{ const f=form(event); void call('schedules',{...tripPayload(f),
          weekdays:f.getAll('weekday').map(Number),departureLocal:value(f,'departure'),startsOn:value(f,'start'),endsOn:value(f,'end'),
        }); }}>{tripFields}{field(l('وقت بغداد','Baghdad time'),'departure','time')}
          {field(l('تاريخ البداية','Start date'),'start','date')}{field(l('تاريخ النهاية','End date'),'end','date')}
          <fieldset><legend>{l('الأيام','Days')}</legend>{['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'].map((day,i)=>
            <label key={day} className="actions"><input type="checkbox" name="weekday" value={i} style={{width:'auto'}} />
              {l(day,['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]!)}</label>)}</fieldset><button>{t.save}</button></form>
        <Rows rows={data.schedules} cols={[[ 'departure_local',t.departure ],['starts_on',l('البداية','Starts')],['ends_on',l('النهاية','Ends')]]} locale={locale} />
      </details>
      <details className="panel" id="operator-section-7"><summary>{t.groups}</summary>
        <form className="form-grid" onSubmit={event=>{ const f=form(event); void call('groups',{
          routeId:value(f,'routeId'),name:value(f,'name'),kind:value(f,'kind'),visibility:value(f,'visibility'),
          capacity:Number(value(f,'capacity')),periodDays:Number(value(f,'periodDays')),fareIqd:Number(value(f,'fareIqd')),
        }); }}>{field(t.name,'name')}{fieldSelect(l('المسار','Route'),'routeId',data.routes,'name')}
          <Field label={l('نوع الكروب','Group type')}><select name="kind">
            <option value="university">{l('جامعة','University')}</option><option value="employee">{l('موظفون','Employees')}</option>
            <option value="private">{l('خاص','Private')}</option><option value="public">{l('عام','Public')}</option></select></Field>
          <Field label={l('العضوية','Membership')}><select name="visibility">
            <option value="public">{l('مفتوحة','Open')}</option><option value="approval">{l('تحتاج موافقة','Approval required')}</option>
            <option value="invite">{l('بالدعوة','Invitation only')}</option></select></Field>
          {field(l('السعة','Capacity'),'capacity','number')}{field(l('مدة الاشتراك بالأيام','Subscription days'),'periodDays','number')}
          {field(l('الأجرة بالدينار','Fare in IQD'),'fareIqd','number')}<button>{t.save}</button></form>
        {data.groups.map(row=><button key={String(row.id)} className="quiet" onClick={()=>void a.run(()=>rosterLoad(String(row.id)))}>{row.name}</button>)}
        {roster && <><Rows rows={roster.members} cols={[[ 'display_name',t.name ],['account_id',l('معرّف الحساب','Account ID')],['status',l('الحالة','Status')],['paid_until',l('مدفوع إلى','Paid through')]]} locale={locale} />
          {roster.members.filter(member => member.status === 'active' && member.paid_until).map(member => <button
            className="quiet" key={String(member.account_id)} onClick={() => void a.run(async () => {
              if (!window.confirm(l('هل استلمت مبلغ التجديد نقداً؟','Have you received the renewal payment in cash?'))) return;
              const scope = `${roster.id}:${member.account_id}:${member.paid_until}`;
              const key = renewalKeys.current.get(scope) ?? crypto.randomUUID();
              renewalKeys.current.set(scope,key);
              await api(`${path}/groups/${roster.id}`,'POST',{
                accountId: member.account_id, action:'renew_cash', key, paidUntil: member.paid_until,
              });
              renewalKeys.current.delete(scope);
              await rosterLoad(roster.id);
            })}>{l('تجديد نقدي','Renew with cash')} · {member.display_name}</button>)}
          <form onSubmit={event=>{ const f=form(event); void a.run(async()=>{
            await api(`${path}/groups/${roster.id}`,'POST',{accountId:value(f,'accountId'),action:value(f,'action')}); await rosterLoad(roster.id);
          }); }}>{field(l('معرّف الحساب','Account ID'),'accountId')}
            <Field label={l('الإجراء','Action')}><select name="action">
              <option value="invite">{l('دعوة','Invite')}</option><option value="approve">{l('قبول','Approve')}</option>
              <option value="remove">{l('إزالة','Remove')}</option><option value="record_cash">{l('تسجيل مبلغ مستلم نقداً','Record cash received')}</option>
            </select></Field><button>{t.save}</button></form>
          {roster.reports.map((report,index)=><form key={index} onSubmit={event=>{const f=form(event);void a.run(async()=>{
            await api(`${path}/messages/${report.message_id}/hide`,'POST',{reason:value(f,'reason')});await rosterLoad(roster.id);
          }); }}><p>{report.body} · {report.reason}</p>{!report.hidden_at && <>{field(l('سبب الإخفاء','Reason to hide'),'reason')}<button>{l('إخفاء الرسالة','Hide message')}</button></>}</form>)}
        </>}
      </details>
      <details className="panel" id="operator-section-8"><summary>{l('التقارير والشكاوى','Reports and complaints')}</summary>
        <Rows rows={data.payments} cols={[[ 'status',l('الحالة','Status') ],['transactions',l('العمليات','Transactions')],['amount_iqd',l('المبلغ بالدينار','Amount in IQD')]]} locale={locale} />
        <button className="quiet" onClick={()=>downloadCsv('darb-trips.csv',
          [['Route','Departure UTC','Status','Fare IQD','Reservations'],...data.trips.map(row=>[row.name,row.departure_at,row.status,row.fare_iqd,row.reservations])],
        row=>row)}>{l('تصدير الرحلات','Export trips')}</button>
        {data.complaints.map(row=><div className="card" key={String(row.id)}><p>{row.body}</p><strong>{status(locale,row.status)}</strong>
          {row.status==='open' && <form onSubmit={event=>{ const f=form(event);void call(`complaints/${row.id}`,{response:value(f,'response')}); }}>
            <Field label={l('الرد','Response')}><textarea name="response" required minLength={3} defaultValue={String(row.response??'')} /></Field><button>{t.send}</button>
          </form>}</div>)}
      </details>
    </div></div>
  </section>;
}

export function AdminPortal({ locale, view }: { locale:Locale; view:string[] }) {
  const t=messages[locale];const {actor,setActor}=useActor();const a=useActions(locale);
  const [result,setResult]=useState<AdminData>();
  const [purpose,setPurpose]=useState('');
  const [profile,showProfile]=useState(false);
  const load=async(reason:string)=>setResult(await api('admin/review','POST',{reason}));
  const l=(ar:string,en:string)=>pick(locale,ar,en);
  const post=(path:string,body:unknown)=>a.run(async()=>{ await api(`admin/${path}`,'POST',body);await load(purpose); },l('تم الحفظ.','Saved.'));
  const verify=(row:Row,type:string,id:string)=> <form onSubmit={event=>{const f=form(event);void post(`verify/${type}/${id}`,{
    outcome:value(f,'outcome'),reason:value(f,'reason'),organizationId:type==='driver'?row.organization_id:undefined,
  });}}><Field label={l('نتيجة المراجعة','Review outcome')}><select name="outcome">
    <option value="verified">{l('اعتماد','Approve')}</option><option value="rejected">{l('رفض','Reject')}</option>
  </select></Field><Field label={l('السبب','Reason')}><input name="reason" minLength={3} required /></Field><button>{t.save}</button></form>;
  const role = (name:PlatformRole)=>actor?.roles.includes(name);
  const observedTrips = result?.operations.reduce((total, row) => total + Number(row.trips), 0) ?? 0;
  return <Shell locale={locale} view={view} portal="admin">
    {!actor ? <Account locale={locale} actor={actor} onActor={setActor} privileged allowRegister={false} /> : <section className="section">
      <div className="heading portal-banner"><h1>{t.admin}</h1><button className="quiet" onClick={()=>showProfile(!profile)}>{t.profile}</button></div>
      {profile && <Account locale={locale} actor={actor} onActor={updated=>{if(!updated)setResult(undefined);setActor(updated);}} allowRegister={false} />}
      {!actor.mfa || !actor.roles.length ? <Empty>{l('يلزم امتلاك صلاحية إدارية وتفعيل المصادقة متعددة العوامل.','An administrative grant and multi-factor authentication are required.')}</Empty>
        : <form className="panel form-grid" onSubmit={event=>{const f=form(event); const reason=value(f,'reason');setPurpose(reason);void a.run(()=>load(reason));}}>
          <Field label={l('الغرض من الاطلاع','Purpose of access')}><input name="reason" required minLength={3} maxLength={2000} /></Field>
          <button>{l('فتح السجلات','Open records')}</button></form>}
      <Notice {...a} locale={locale} />
      {result && <div className="subgrid">
        {(role('verification')||role('admin')||role('super_admin')) && <>
          <details className="panel"><summary>{l('طلبات التحقق من المشغّلين','Operator verification')}</summary>
            {!result.reviews.length && <Empty>{l('لا توجد طلبات.','No requests.')}</Empty>}
            {result.reviews.map(row=><article key={String(row.id)} className="card"><h3>{row.name}</h3><strong>{status(locale,row.status)}</strong>
              {row.documents.map(doc=><div key={doc.id} className="actions">
                <button className="quiet" onClick={()=>void a.run(async()=>{const response=await api<{url:string}>(`admin/documents/${doc.id}`);window.location.assign(response.url);})}>{doc.name}</button>
                {doc.expires_at && <span>{doc.expires_at}</span>}</div>)}
              {row.status==='pending' && verify({},'organization',row.id)}</article>)}
          </details>
          <details className="panel"><summary>{l('المركبات والسائقون','Vehicles and drivers')}</summary>
            {result.vehicles.map(row=><article key={String(row.id)} className="card"><h3>{row.label} · {row.organization}</h3>
              <strong>{status(locale,row.verification_status)}</strong>{verify(row,'vehicle',String(row.id))}</article>)}
            {result.drivers.map(row=><article key={`${row.organization_id}:${row.account_id}`} className="card"><h3>{row.display_name} · {row.organization}</h3>
              <strong>{status(locale,row.verification_status)}</strong>{verify(row,'driver',String(row.account_id))}</article>)}
          </details>
        </>}
        {(role('support')||role('admin')||role('super_admin')) && <>
          <details className="panel"><summary>{l('الشكاوى','Complaints')}</summary>{result.complaints.map(row=><article key={String(row.id)} className="card">
            <strong>{status(locale,row.status)}</strong><p>{row.body}</p><p>{row.response}</p>
            {row.status==='open' && <form onSubmit={event=>{const f=form(event);void post(`complaints/${row.id}/resolve`,{response:value(f,'response')});}}>
              <Field label={l('الرد النهائي','Resolution')}><textarea name="response" minLength={3} required /></Field><button>{t.save}</button></form>}
          </article>)}</details>
          <details className="panel"><summary>{l('الحوادث والتأخير','Incidents and delays')}</summary>
            <Rows rows={result.incidents} cols={[[ 'kind',l('النوع','Type') ],['body',l('التقرير','Report')],['created_at',t.date]]} locale={locale} /></details>
        </>}
        {(role('regulatory')||role('admin')||role('super_admin')) && <details className="panel" open>
          <summary>{l('إحصاءات الرحلات خلال ٣٠ يوماً','Trip statistics over 30 days')}</summary>
          {observedTrips > 0 && <ul className="operation-meters">{result.operations.map(row => <li key={String(row.status)}>
            <span>{status(locale,row.status)}</span><meter min={0} max={observedTrips} value={Number(row.trips)}
              aria-label={status(locale,row.status)} /> <strong>{row.trips}</strong>
          </li>)}</ul>}
          <Rows rows={result.operations} cols={[[ 'status',l('الحالة','Status') ],['trips',t.trips],['operators',t.operatorName]]} locale={locale} />
          <button className="quiet" onClick={()=>downloadCsv('darb-operational-report.csv',
            [['Status','Trips','Operators'],...result.operations.map(row=>[row.status,row.trips,row.operators])],row=>row)}>{l('تصدير التقرير','Export report')}</button>
        </details>}
        {(role('admin')||role('super_admin')) && <>
          <details className="panel"><summary>{l('حسابات المستخدمين','User accounts')}</summary>
            {result.accounts.map(row=><article className="card" key={String(row.id)}><h3>{row.display_name}</h3><p><bdi>{row.email}</bdi></p>
              <form onSubmit={event=>{const f=form(event);void post(`accounts/${row.id}/status`,{suspend:!row.suspended_at,reason:value(f,'reason')});}}>
                <Field label={l('السبب','Reason')}><input name="reason" required minLength={3} /></Field>
                <button>{row.suspended_at?l('إعادة التفعيل','Reactivate'):l('إيقاف الحساب','Suspend account')}</button></form>
              {role('super_admin') && row.id!==actor.id && <form onSubmit={event=>{const f=form(event);void post(`accounts/${row.id}/roles`,{
                role:value(f,'role'),grant:value(f,'action')==='grant',reason:value(f,'reason'),
              });}}><Field label={l('الصلاحية','Role')}><select name="role">
                <option value="support">{l('الدعم','Support')}</option><option value="verification">{l('التحقق','Verification')}</option>
                <option value="regulatory">{l('الرقابة','Regulatory')}</option><option value="admin">{l('إدارة المنصة','Platform administration')}</option></select></Field>
                <Field label={l('الإجراء','Action')}><select name="action"><option value="grant">{l('منح','Grant')}</option><option value="revoke">{l('سحب','Revoke')}</option></select></Field>
                <Field label={l('السبب','Reason')}><input name="reason" required minLength={3} /></Field><button>{t.save}</button></form>}
            </article>)}
          </details>
          <details className="panel"><summary>{l('تسوية المدفوعات','Payment reconciliation')}</summary>
            <Rows rows={result.payments} cols={[[ 'provider',l('الوسيلة','Method') ],['status',l('الحالة','Status')],['amount_iqd',l('الدينار العراقي','IQD')]]} locale={locale} /></details>
          <details className="panel"><summary>{l('سجل التدقيق','Audit log')}</summary>
            <Rows rows={result.logs} cols={[[ 'action',l('الإجراء','Action') ],['reason',l('السبب','Reason')],['created_at',t.date]]} locale={locale} /></details>
        </>}
      </div>}
    </section>}
  </Shell>;
}
