'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { baghdadDay, currency, dateTime, messages, queryString,
  type Actor, type BabilPilot, type Booking, type Group, type Locale, type Location, type Place, type Seat, type Ticket, type Trip } from '@darb/shared';
import { Account } from './account';
import { api, Empty, Field, form, Notice, pick, useActions, useActor, value } from './common';
import { HomeSections, type Release } from './homepage';
import { LocationMap } from './location-map';
import { PassengerShell, type PassengerLinks } from './passenger-shell';

export function Passenger({ locale, view, links, release }: {
  locale: Locale; view: string[]; links: PassengerLinks; release: Release | null;
}) {
  const { actor, setActor } = useActor();
  const t = messages[locale];
  const mode = view[1] === 'register' || view[1] === 'recover' ? view[1] : 'login';
  return <PassengerShell locale={locale} view={view} links={links} actor={actor} onActor={setActor}>
    {view[0] === 'profile' ? <div id="settings" className="passenger-account"><Account key={mode} locale={locale} actor={actor} onActor={setActor} initialMode={mode} />{actor && <Inbox locale={locale} />}</div>
      : view[0] === 'groups' ? <TransportGroups locale={locale} actor={actor} mine={view[1] === 'mine'} />
      : view[0] === 'trips' || view[0] === 'tickets' ? <Bookings locale={locale} actor={actor} ticketsOnly={view[0] === 'tickets'} />
      : view.length === 0 ? <Search locale={locale} actor={actor} links={links} release={release} />
      : <Empty>{t.failed}</Empty>}
  </PassengerShell>;
}

function Search({ locale, actor, links, release }: {
  locale: Locale; actor?: Actor | null; links: PassengerLinks; release: Release | null;
}) {
  const t = messages[locale];
  const a = useActions(locale);
  const [places, setPlaces] = useState<Place[]>();
  const [tripList, setTripList] = useState<Trip[]>();
  const [search, setSearch] = useState<{ from: string; to: string; date: string }>();
  const [direction, setDirection] = useState('departure');
  const [activeTrip, setActiveTrip] = useState<Trip>();
  const [today, setToday] = useState('');
  const [day, setDay] = useState('');
  const [pilot, setPilot] = useState<BabilPilot | null>(null);
  const results = useRef<HTMLHeadingElement>(null);
  const [endpoints, setEndpoints] = useState({ from: '', to: '' });
  const [stopFilter, setStopFilter] = useState('');
  const loadPlaces = () => a.run(async () => setPlaces(await api('stops')));
  useEffect(() => { const current = baghdadDay(); setToday(current); setDay(current); }, []);
  useEffect(() => {
    if (actor === undefined) return;
    let active = true;
    setPilot(null);
    setEndpoints({ from: '', to: '' });
    setPlaces(undefined);
    setTripList(undefined);
    setActiveTrip(undefined);
    setSearch(undefined);
    void a.run(async () => {
      const catalog = await api<Place[]>('stops');
      if (active) setPlaces(catalog);
    });
    if (actor) void api<{ pilot: BabilPilot | null }>('trips/academic-babil').then(result => {
      if (active) setPilot(result.pilot);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [actor?.id, actor === undefined]);
  const load = (input: NonNullable<typeof search>, sort: string) => a.run(async () => {
    setActiveTrip(undefined);
    setTripList(await api(`trips?${queryString({ ...input, sort })}`));
  });
  const name = (place: Place) => locale === 'ar' ? place.name_ar : place.name_en;
  const options = (selected: string) => {
    const filtered = places?.filter(place => place.id === selected ||
      [place.name_ar, place.name_en, place.governorate_ar, place.governorate_en].join(' ').toLocaleLowerCase().includes(stopFilter.trim().toLocaleLowerCase()));
    const grouped = new Map<string, Place[]>();
    for (const place of filtered ?? []) {
      const governorate = (locale === 'ar' ? place.governorate_ar : place.governorate_en) ?? '';
      const stops = grouped.get(governorate);
      if (stops) stops.push(place);
      else grouped.set(governorate, [place]);
    }
    return [...grouped].map(([governorate, stops]) => {
      const entries = stops.map(place => <option key={place.id} value={place.id}>{name(place)}</option>);
      return governorate ? <optgroup key={governorate} label={governorate}>{entries}</optgroup> : entries;
    });
  };
  return <>
    <section className="hero passenger-hero"><div className="hero-copy"><h1>{t.where}</h1>
      <p>{pick(locale, 'اختار محطاتك وتاريخ السفر حتى تشوف رحلات الباص المتوفرة.', 'Find your bus, choose your seat and keep your ticket with you.')}</p></div>
    </section>
    <section className="search-panel passenger-search" id="trip-search" aria-label={t.search}>
      <form onSubmit={event => {
        const data = form(event);
        const input = { from: value(data,'from'), to: value(data,'to'), date: value(data,'date') };
        setSearch(input); void load(input, direction);
      }}>
        <Field label={t.from}><select name="from" required disabled={!places?.length} value={endpoints.from} onChange={event => {
          const from = event.currentTarget.value;
          setEndpoints(current => ({ ...current, from }));
        }}><option value="">{t.select}</option>{options(endpoints.from)}</select></Field>
        <button className="quiet swap-stops" type="button" aria-label={pick(locale, 'بدّل المحطات', 'Swap stops')} disabled={!endpoints.from && !endpoints.to} onClick={() => setEndpoints(current => ({ from: current.to, to: current.from }))}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 8h17l-4-4M21 16H4l4 4" /></svg>
        </button>
        <Field label={t.to}><select name="to" required disabled={!places?.length} value={endpoints.to} onChange={event => {
          const to = event.currentTarget.value;
          setEndpoints(current => ({ ...current, to }));
        }}><option value="">{t.select}</option>{options(endpoints.to)}</select></Field>
        <Field label={t.date}><input type="date" name="date" required min={today || undefined} value={day} onChange={event => setDay(event.target.value)} /></Field>
        <button disabled={a.busy || !places?.length || (!!endpoints.from && endpoints.from === endpoints.to)}>{t.search}</button>
        {!!places?.length && <details className="stop-filter"><summary>{pick(locale, 'ابحث عن محطة أو محافظة', 'Find a stop or governorate')}</summary>
          <Field label={pick(locale, 'المحطة أو المحافظة', 'Stop or governorate')}><input type="search" value={stopFilter} onChange={event => setStopFilter(event.target.value)} /></Field>
        </details>}
      </form>
    </section>
    <section className="section trip-results"><div className="heading"><h2 ref={results} tabIndex={-1}>{t.results}</h2>
      <div className="actions"><a className="text-link" href={`/${locale}/trips`}>{t.trips}</a>
      {!!tripList?.length && <select aria-label={pick(locale,'ترتيب الرحلات','Sort trips')} value={direction} onChange={event => {
        setDirection(event.target.value); if (search) void load(search, event.target.value);
      }}><option value="departure">{t.soonest}</option><option value="fare">{t.price}</option></select>}</div>
    </div>
      <Notice {...a} locale={locale} />
      {a.error && <button className="quiet" onClick={() => search ? void load(search, direction) : void loadPlaces()}>{t.retry}</button>}
      {places?.length === 0 && <Empty>{t.emptyStops}</Empty>}
      {!tripList && !!places?.length && !a.busy && <Empty>{pick(locale,'حدد محطاتك فوق حتى تشوف الرحلات.','Select your stops above to see available trips.')}</Empty>}
      {a.busy && search && !tripList && <div className="trip-skeleton card" aria-hidden="true"><span /><span /><span /></div>}
      {tripList?.length === 0 && <Empty>{t.emptyTrips}</Empty>}
      <div className="cards">{tripList?.map(trip => <article className="card trip" key={trip.id}>
        <div><h3>{trip.operator}</h3><p className="muted">{trip.route} · {trip.vehicle}</p>
          {search && <p>{places?.filter(place => place.id === search.from).map(name)} · {places?.filter(place => place.id === search.to).map(name)}</p>}</div>
        <div className="trip-times"><div><strong>{t.departure}</strong><time dateTime={trip.departure_at}>{dateTime(trip.departure_at,locale)}</time></div>
          <span aria-hidden="true" /><div><strong>{pick(locale,'الوصول','Arrival')}</strong><time dateTime={trip.arrival_at}>{dateTime(trip.arrival_at,locale)}</time></div></div>
        <div className="trip-fare"><span className="fare">{currency(trip.fare_iqd,locale)}</span>
          <small>{trip.available} {pick(locale, 'مقعد متوفر', 'seats available')}</small>
          <button disabled={!trip.available} onClick={() => setActiveTrip(trip)}>{trip.available ? t.seats : pick(locale,'ممتلئة','Sold out')}</button></div>
      </article>)}</div>
      {activeTrip && search && <SeatSelection key={activeTrip.id} locale={locale} actor={actor} trip={activeTrip}
        from={search.from} to={search.to} close={() => setActiveTrip(undefined)} />}
    </section>
    <HomeSections locale={locale} links={links} release={release} authenticated={!!actor} pilot={actor && pilot &&
      <section className="home-section home-owner" aria-labelledby="babil-pilot">
        <div><p>{pick(locale, 'تجربة أكاديمية · بابل', 'Academic test · Babil')}</p>
          <h2 id="babil-pilot">{pick(locale, 'خط جامعة بابل', 'University of Babylon Transport Line')}</h2>
          <p>{name(pilot.origin)} · {name(pilot.destination)}</p>
          <p><time dateTime={pilot.departure_at}>{dateTime(pilot.departure_at, locale)}</time> · {currency(pilot.fare_iqd, locale)} · {t.payOnBoard}</p>
        </div>
        <button disabled={a.busy} onClick={() => {
          const input = { from: pilot.origin.id, to: pilot.destination.id, date: pilot.day };
          setEndpoints({ from: input.from, to: input.to }); setDay(input.date); setSearch(input);
          void load(input, direction);
          results.current?.focus();
        }}>{pick(locale, 'شوف الرحلة التجريبية', 'Find the academic trip')}</button>
      </section>} />
  </>;
}

function SeatSelection({ locale, actor, trip, from, to, close }: {
  locale: Locale; actor?: Actor | null; trip: Trip; from: string; to: string; close: () => void;
}) {
  const t = messages[locale];
  const a = useActions(locale);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [selected, setSelected] = useState('');
  const [booking, setBooking] = useState<Booking>();
  const keys = useRef(new Map<string,string>());
  const columns = Math.max(1, ...seats.map(seat => seat.column_number));
  const aisle = columns >= 4 && columns <= 8 ? Math.floor(columns / 2) : columns;
  const load = async () => {
    const inventory = await api<Seat[]>(`trips/${trip.id}/seats?${queryString({ from,to })}`);
    setSeats(inventory);
    setSelected(current => inventory.some(seat => seat.label === current && seat.available) ? current : '');
  };
  useEffect(() => { void a.run(load); }, []); // Load the selected trip's inventory.
  return <article className="card" aria-label={t.seats}><div className="heading"><h2>{t.seats}</h2>
    <button className="quiet" onClick={close}>{t.close}</button></div><Notice {...a} locale={locale} />
    {booking?.status === 'confirmed' ? <><strong>{t.ticketReady}</strong><a className="button" href={`/${locale}/tickets`}>{t.tickets}</a></>
      : booking?.status === 'held' ? <>
        <p>{t.holdUntil} <time dateTime={booking.expires_at}>{dateTime(booking.expires_at,locale)}</time> · {t.payOnBoard}</p>
        <div className="actions">
          <button disabled={a.busy} onClick={() => void a.run(async () => setBooking(await api(`bookings/${booking.id}/confirm`,'POST')))}>{t.confirm}</button>
          <button className="quiet" disabled={a.busy} onClick={() => void a.run(async () => {
            await api(`bookings/${booking.id}/cancel`,'POST'); keys.current.delete(selected); setBooking(undefined); await load();
          })}>{t.cancel}</button>
        </div>
      </> : <>
        <div className="bus-layout"><div className="bus-interior"><div className="bus-front">{t.driver}</div>
        <div className="seat-grid" style={{ gridTemplateColumns: `repeat(${aisle}, minmax(2.6rem,1fr))${aisle < columns ? ` .7rem repeat(${columns - aisle}, minmax(2.6rem,1fr))` : ''}` }}>
          {seats.map(seat => <button key={seat.label} type="button" className={selected === seat.label ? 'selected' : 'quiet'}
            aria-label={`${t.seat} ${seat.label}`} aria-pressed={selected === seat.label}
            style={{ gridRow: seat.row_number, gridColumn: seat.column_number + Number(seat.column_number > aisle) }}
            disabled={!seat.available} onClick={() => setSelected(selected === seat.label ? '' : seat.label)}>{seat.label}</button>)}
        </div></div><div><ul className="bus-legend">
          <li><span />{pick(locale, 'متوفر', 'Available')}</li><li><span className="selected" />{pick(locale, 'اختيارك', 'Selected')}</li>
          <li><span className="unavailable" />{pick(locale, 'محجوز أو غير متاح', 'Reserved or unavailable')}</li>
        </ul><p><strong>{currency(trip.fare_iqd, locale)}</strong> · {t.payOnBoard}</p>
        {selected && <p>{t.seat} <bdi>{selected}</bdi></p>}
        {actor && <p>{actor.displayName}</p>}
        {actor ? <div className="actions"><button disabled={!selected || a.busy} onClick={() => void a.run(async () => {
          let key = keys.current.get(selected);
          if (!key) { key = crypto.randomUUID(); keys.current.set(selected,key); }
          try { setBooking(await api('bookings/hold','POST',{ tripId: trip.id, from, to, seat: selected, key })); }
          catch (error) { await load().catch(() => undefined); throw error; }
        })}>{t.hold}</button><button className="quiet" onClick={() => void a.run(load)}>{t.refresh}</button></div>
          : <a className="button" href={`/${locale}/profile`}>{t.signIn}</a>}
        </div></div>
      </>}
  </article>;
}

function TrackingPanel({ locale, id }: { locale: Locale; id: string }) {
  const t = messages[locale];
  const a = useActions(locale);
  const [location, setLocation] = useState<Location>();
  useEffect(() => {
    let appOpen = true;
    let socket: WebSocket | undefined;
    const refresh = async () => {
      const result = await api<Location>(`trips/${id}/location`);
      if (appOpen) setLocation(result);
    };
    const connect = async () => {
      await refresh();
      try {
        const grant = await api<{ url: string | null; token: string }>(`trips/${id}/live`,'POST');
        if (!appOpen || !grant.url) return;
        socket = new WebSocket(grant.url);
        socket.onopen = () => socket?.send(JSON.stringify({ token: grant.token }));
        socket.onmessage = event => { if (appOpen) setLocation(JSON.parse(event.data)); };
      } catch { /* Authorized HTTP polling remains available. */ }
    };
    void a.run(connect);
    const poll = setInterval(() => {
      if (socket?.readyState !== WebSocket.OPEN) void connect().catch(() => { if (appOpen) setLocation(undefined); });
    }, 12000);
    return () => { appOpen = false; clearInterval(poll); socket?.close(); };
  }, [id]);
  return <div className="panel">
    <Notice {...a} locale={locale} /><strong>{location ? t[location.status] : t.offline}</strong>
    {location?.sample && <><p><bdi>{location.sample.latitude.toFixed(5)}, {location.sample.longitude.toFixed(5)}</bdi>
      {' · '}<time dateTime={location.sample.recorded_at}>{dateTime(location.sample.recorded_at,locale)}</time>
      {' · '}<bdi>±{Math.ceil(location.sample.accuracy_m)} m</bdi></p>
      <LocationMap sample={location.sample} locale={locale} /></>}
  </div>;
}

function Bookings({ locale, actor, ticketsOnly }: { locale: Locale; actor?: Actor | null; ticketsOnly: boolean }) {
  const t = messages[locale];
  const a = useActions(locale);
  const [bookings,setBookings] = useState<Booking[]>();
  const [ticket,setTicket] = useState<{ item: Ticket; image: string }>();
  const [tracking,setTracking] = useState('');
  const load = async () => setBookings(await api('bookings'));
  useEffect(() => { if (actor) void a.run(load); }, [actor]);
  const displayed = bookings?.filter(item => !ticketsOnly || !!item.ticket_id);
  if (!actor) return <section className="section"><h1>{ticketsOnly ? t.tickets : t.trips}</h1>
    {actor === undefined ? <Notice busy locale={locale} /> : <a className="button" href={`/${locale}/profile`}>{t.signIn}</a>}</section>;
  return <section className="section"><h1>{ticketsOnly ? t.tickets : t.trips}</h1><Notice {...a} locale={locale} />
    {displayed?.length === 0 && <Empty>{ticketsOnly ? t.noTickets : t.emptyBookings}</Empty>}
    {displayed?.map(item => <article className="card" key={item.id}>
      <div className="heading"><h3>{locale === 'ar' ? item.board_ar : item.board_en} · {locale === 'ar' ? item.drop_ar : item.drop_en}</h3>
        <strong>{t[item.status]}</strong></div>
      <p>{item.operator} · {dateTime(item.departure_at,locale)} · {t.seat} <bdi>{item.seat_label}</bdi> · {currency(item.fare_iqd,locale)}</p>
      <div className="actions">
        {item.ticket_id && <button onClick={() => void a.run(async () => {
          const record = await api<Ticket>(`bookings/${item.id}/ticket`);
          setTicket({ item: record, image: await QRCode.toDataURL(record.qr, { width: 240, margin: 3 }) });
        })}>{t.tickets}</button>}
        {['held','confirmed'].includes(item.status) && <button className="quiet" onClick={() => void a.run(async () => {
          await api(`bookings/${item.id}/cancel`,'POST'); setTicket(undefined); await load();
        })}>{t.cancel}</button>}
        {item.status === 'held' && <button onClick={() => void a.run(async () => { await api(`bookings/${item.id}/confirm`,'POST'); await load(); })}>{t.confirm}</button>}
        {['confirmed','boarded'].includes(item.status) && <button className="quiet" onClick={() => setTracking(tracking === item.id ? '' : item.id)}>{t.track}</button>}
      </div>
      {ticket?.item.id === item.id && <div className="panel ticket boarding-pass">
        <div><h3>درب · DARB</h3><dl>
          <dt>{t.name}</dt><dd>{ticket.item.passenger}</dd>
          <dt>{t.from}</dt><dd>{locale === 'ar' ? ticket.item.board_ar : ticket.item.board_en}</dd>
          <dt>{t.to}</dt><dd>{locale === 'ar' ? ticket.item.drop_ar : ticket.item.drop_en}</dd>
          <dt>{t.departure}</dt><dd>{dateTime(ticket.item.departure_at,locale)}</dd>
          <dt>{t.seat}</dt><dd><bdi>{ticket.item.seat_label}</bdi></dd>
          <dt>{t.operator}</dt><dd>{ticket.item.operator}</dd>
          <dt>{pick(locale, 'حالة التذكرة', 'Ticket status')}</dt><dd>{t[ticket.item.status]}</dd>
          <dt>{t.receipt}</dt><dd><bdi>{ticket.item.id}</bdi></dd>
        </dl></div>
        <img src={ticket.image} width="240" height="240" alt={pick(locale,'رمز التذكرة','Ticket QR code')} />
      </div>}
      {tracking === item.id && <TrackingPanel locale={locale} id={item.trip_id} />}
      {!ticketsOnly && <details><summary>{t.report}</summary><form onSubmit={event => {
        const input = form(event); void a.run(() => api(`bookings/${item.id}/complaints`,'POST',{ text: value(input,'text') }), t.send + ' ✓');
      }}><Field label={t.report}><textarea name="text" minLength={3} maxLength={2000} required /></Field><button>{t.send}</button></form></details>}
      {!ticketsOnly && item.status === 'completed' && <form onSubmit={event => {
        const input = form(event); void a.run(() => api(`bookings/${item.id}/rating`,'POST',{ score: Number(value(input,'score')) }), t.save + ' ✓');
      }}><Field label={t.rating}><select name="score">{[1,2,3,4,5].map(score => <option key={score}>{score}</option>)}</select></Field><button>{t.save}</button></form>}
    </article>)}
  </section>;
}

type GroupDetail = {
  trips: { id: string; status: string; departure_at: string; attendance: string | null }[];
  subscriptions: { id: string; starts_at: string; ends_at: string; fare_iqd: number }[];
  messages: { id: string; display_name: string; body: string; created_at: string }[]; stops: Place[];
};
function TransportGroups({ locale, actor, mine }: { locale: Locale; actor?: Actor | null; mine: boolean }) {
  const t = messages[locale]; const a = useActions(locale);
  const [groups, setGroups] = useState<Group[]>();
  const [open, setOpen] = useState<{ id: string; details: GroupDetail }>();
  const [track, setTrack] = useState('');
  const load = async () => {
    const discovered = await api<Group[]>('groups');
    setGroups(mine ? discovered.filter(group => group.membership && group.membership !== 'removed') : discovered);
  };
  const detail = async (id: string) => setOpen({ id, details: await api(`groups/${id}`) });
  useEffect(() => { void a.run(load); }, [actor]);
  return <section className="section"><h1>{mine ? pick(locale,'كروباتي','My groups') : t.groups}</h1><Notice {...a} locale={locale} />
    {mine && actor === null && <a className="button" href={`/${locale}/profile`}>{t.signIn}</a>}
    {groups?.length === 0 && <Empty>{t.noGroups}</Empty>}
    {groups?.map(group => <article key={group.id} id={`group-${group.id}`} className="card home-group group-catalog-card">
      <div className="heading"><div><h2>{group.name}</h2><p className="muted">{group.operator}</p></div>
        <p><strong className="fare">{currency(group.fare_iqd,locale)}</strong> / {group.period_days} {pick(locale,'يوم','days')}</p></div>
      <p className="muted">{pick(locale,'سعة الكروب','Group capacity')} <bdi>{group.capacity}</bdi></p>
      <div className="actions">{group.membership === 'active' ? <>
        <span className="membership-status">{pick(locale,'عضويتك فعّالة','Active membership')}</span>
        <button onClick={() => void a.run(() => detail(group.id))}>{t.share}</button>
      </> : group.membership === 'requested' ? <span className="membership-status">{pick(locale,'بانتظار موافقة المشغّل','Waiting for operator approval')}</span>
        : group.membership === 'removed' ? <span className="membership-status">{pick(locale,'العضوية ملغاة','Membership ended')}</span>
        : actor ? <button onClick={() => void a.run(async () => { await api(`groups/${group.id}/join`,'POST'); await load(); })}>{t.join}</button>
        : <a className="button" href={`/${locale}/profile`}>{t.signIn}</a>}</div>
      {actor && open?.id === group.id && <div className="group-details">
        <h3>{pick(locale,'وين يصعدون الركاب؟','Boarding stops')}</h3>
        <p>{open.details.stops.map(stop => locale === 'ar' ? stop.name_ar : stop.name_en).join(' · ')}</p>
        <h3>{pick(locale,'الاشتراكات','Subscriptions')}</h3>
        {open.details.subscriptions.length ? <ul className="data-list">{open.details.subscriptions.map(s => <li key={s.id}>
          {dateTime(s.starts_at,locale)} · {dateTime(s.ends_at,locale)} · {currency(s.fare_iqd,locale)}
        </li>)}</ul>
          : <Empty>{pick(locale,'ماكو اشتراك مسجل. تواصل مع المشغّل بخصوص الدفع.','No subscription recorded. Contact the operator for payment.')}</Empty>}
        <h3>{pick(locale,'مواعيد الباص','Bus schedule')}</h3>
        {open.details.trips.map(trip => <div className="card" key={trip.id}><time dateTime={trip.departure_at}>{dateTime(trip.departure_at,locale)}</time>
          <div className="actions"><button className="quiet" onClick={() => setTrack(track === trip.id ? '' : trip.id)}>{t.track}</button>
            {trip.status === 'published' && <button className="quiet" disabled={trip.attendance === 'absent'} onClick={() => void a.run(async () => {
              await api(`groups/trips/${trip.id}/absent`,'POST'); await detail(group.id);
            })}>{trip.attendance === 'absent' ? pick(locale,'الغياب مسجل','Absence recorded') : pick(locale,'بلّغ عن غيابك','Report absence')}</button>}</div>
          {track === trip.id && <TrackingPanel locale={locale} id={trip.id} />}
        </div>)}
        <h3>{pick(locale,'رسائل الكروب','Group messages')}</h3>
        <form onSubmit={event => { const data = form(event); void a.run(async () => {
          await api(`groups/${group.id}/messages`,'POST',{ text: value(data,'text') }); await detail(group.id);
        }); }}><Field label={pick(locale,'رسالة','Message')}><textarea name="text" minLength={3} maxLength={2000} required /></Field><button>{t.send}</button></form>
        <ul className="data-list">{open.details.messages.map(message => <li key={message.id}><strong>{message.display_name}</strong><p>{message.body}</p>
          <details><summary>{pick(locale,'بلّغ عن الرسالة','Report message')}</summary><form onSubmit={event => {
            const data = form(event); void a.run(() => api(`groups/messages/${message.id}/report`,'POST',{ reason: value(data,'reason') }),t.send + ' ✓');
          }}><Field label={pick(locale,'السبب','Reason')}><textarea name="reason" minLength={3} required /></Field><button>{t.send}</button></form></details>
        </li>)}</ul>
      </div>}
    </article>)}
  </section>;
}

function Inbox({ locale }: { locale: Locale }) {
  const a = useActions(locale);
  const [items,setItems] = useState<{ id: string; kind: string; created_at: string; read_at: string | null }[]>([]);
  const [invitations,setInvitations] = useState<{ id: string; role: string; name: string }[]>([]);
  const load = async () => {
    setItems(await api('notifications'));
    setInvitations(await api<typeof invitations>('operator/invitations').catch(() => []));
  };
  const labels: Record<string,[string,string]> = {
    ticket_issued: ['تذكرتك جاهزة','Ticket issued'], trip_active: ['الباص بالطريق','Trip started'],
    trip_completed: ['انتهت الرحلة','Trip completed'], trip_delayed: ['الرحلة تأخرت','Trip delayed'],
    trip_incident: ['تحديث عن الرحلة','Trip update'],
    subscription_renewed: ['اشتراكك تجدّد','Subscription renewed'],
  };
  return <section className="section"><h2>{pick(locale,'الإشعارات والدعوات','Notifications and invitations')}</h2>
    <button className="quiet" onClick={() => void a.run(load)}>{messages[locale].refresh}</button><Notice {...a} locale={locale} />
    {items.map(item => <div className="card" key={item.id}>{labels[item.kind]?.[locale === 'ar' ? 0 : 1] ?? pick(locale,'تحديث','Update')}
      {' · '}{dateTime(item.created_at,locale)}{!item.read_at && <button className="quiet" onClick={() => void a.run(async () => {
        await api(`notifications/${item.id}`,'PATCH'); await load();
      })}>{pick(locale,'تعليم كمقروء','Mark as read')}</button>}</div>)}
    {invitations.map(invite => <div className="card" key={invite.id}>{invite.name} · {invite.role}
      <button onClick={() => void a.run(async () => { await api(`operator/invitations/${invite.id}/accept`,'POST'); await load(); })}>
        {pick(locale,'اقبل الدعوة','Accept invitation')}</button></div>)}
  </section>;
}
