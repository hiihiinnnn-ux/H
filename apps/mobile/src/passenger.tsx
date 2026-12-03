import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, Text, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Crypto from 'expo-crypto';
import QRCode from 'react-native-qrcode-svg';
import { ApiError, baghdadDay, queryString, uuid, type BabilPilot, type Booking, type Group, type Location, type Place, type Seat, type Ticket, type Trip } from '@darb/shared';
import { api, removeSavedTicket, savedTickets, saveTicket, useSession } from './session';
import { mayUseOfflineTicket, reconcileSavedTicket } from './ticket-sync';
import { Button, Card, Copy, Input, Notice, Screen, Sheet, useRun, useUi } from './ui';

export function Home() {
  const {t,rtl,date,money,say}=useUi();const a=useRun();const router=useRouter();const {actor,ready}=useSession();
  const [places,setPlaces]=useState<Place[]>();const [picker,setPicker]=useState<'from'|'to'>();
  const [filter,setFilter]=useState('');const [from,setFrom]=useState<Place>();const [to,setTo]=useState<Place>();
  const [day,setDay]=useState(baghdadDay);const [trips,setTrips]=useState<Trip[]>();
  const [pilot,setPilot]=useState<BabilPilot|null>(null);
  const [chosen,setChosen]=useState<Trip>();const [seats,setSeats]=useState<Seat[]>([]);
  const [selected,setSelected]=useState('');const [holding,setHolding]=useState<Booking>();
  const [sort,setSort]=useState('departure');const keys=useRef(new Map<string,string>());
  const name=(place:Place)=>rtl?place.name_ar:place.name_en;
  const load=async()=>setPlaces(await api('stops'));
  useEffect(()=>{
    if(!ready)return;
    let active=true;
    setFrom(undefined);setTo(undefined);setTrips(undefined);setChosen(undefined);setHolding(undefined);setPilot(null);setPlaces(undefined);
    void a.run(async()=>{const result=await api<Place[]>('stops');if(active)setPlaces(result);});
    if(actor)void api<{pilot:BabilPilot|null}>('trips/academic-babil').then(result=>{if(active)setPilot(result.pilot);}).catch(()=>undefined);
    return()=>{active=false;};
  },[actor?.id,ready]);
  const find=async(origin:Place,destination:Place,date:string)=>{
    setChosen(undefined);
    setTrips(await api(`trips?${queryString({from:origin.id,to:destination.id,date,sort})}`));
  };
  const chooseDate=()=>DateTimePickerAndroid.open({
    value:new Date(`${day}T12:00:00`),minimumDate:new Date(`${baghdadDay()}T00:00:00`),mode:'date',
    onValueChange:(_,selectedDate)=>{
      const [month, date]=[selectedDate.getMonth()+1,selectedDate.getDate()].map(num=>String(num).padStart(2,'0'));
      setDay(`${selectedDate.getFullYear()}-${month}-${date}`);
    },
  });
  const choose=async(trip:Trip)=>{
    if(!from||!to)return;
    setSeats(await api(`trips/${trip.id}/seats?${queryString({from:from.id,to:to.id})}`));
    setChosen(trip);setSelected('');setHolding(undefined);
  };
  return <Screen title={t.where} refresh={()=>void a.run(load)} refreshing={a.busy && !chosen}>
    <View style={{backgroundColor:'#202124',padding:19,borderRadius:15,borderStartWidth:4,borderStartColor:'#D62839',gap:4}}>
      <Text style={{color:'#fff',fontSize:25,fontWeight:'800',textAlign:rtl?'right':'left'}}>{say('درب','DARB')}</Text>
      <Text style={{color:'#e8e6e8',fontSize:15,textAlign:rtl?'right':'left'}}>{say('رحلات الباص في العراق','Bus travel in Iraq')}</Text>
    </View>
    <Card><Copy muted>{say('اختار محطاتك وتاريخ السفر.','Choose your stops and travel date.')}</Copy>
      <Button quiet title={from?name(from):t.from} press={()=>{setFilter('');setPicker(picker==='from'?undefined:'from');}} />
      <Button quiet title={to?name(to):t.to} press={()=>{setFilter('');setPicker(picker==='to'?undefined:'to');}} />
      {(from || to) && <Button quiet title={say('بدّل المحطات','Swap stops')} press={()=>{setFrom(to);setTo(from);setTrips(undefined);setChosen(undefined);}} />}
      {picker&&<Sheet title={picker==='from'?t.from:t.to} close={()=>setPicker(undefined)}><Input label={t.select} value={filter} onChangeText={setFilter} />
        {places?.filter(place=>place.id!==(picker==='from'?to?.id:from?.id)&&name(place).toLowerCase().includes(filter.toLowerCase())).slice(0,30)
          .map(place=><Button key={place.id} quiet title={name(place)} press={()=>{
            if(picker==='from')setFrom(place);else setTo(place);setPicker(undefined);setTrips(undefined);setChosen(undefined);
          }} />)}</Sheet>}
      {Platform.OS==='android' ? <Button quiet title={`${t.date} · ${day}`} press={chooseDate} />
        : <Input label={`${t.date} (YYYY-MM-DD)`} value={day} onChangeText={setDay} autoCorrect={false} />}
      <Button quiet title={sort==='departure'?t.soonest:t.price} press={()=>setSort(sort==='departure'?'fare':'departure')} />
      <Button title={t.search} disabled={!from||!to||a.busy} press={()=>{if(from&&to)void a.run(()=>find(from,to,day));}} />
    </Card>
    {pilot && <Card><Copy muted>{say('تجربة أكاديمية · بابل','Academic test · Babil')}</Copy>
      <Copy heading>{say('خط جامعة بابل','University of Babylon Transport Line')}</Copy>
      <Copy>{name(pilot.origin)} · {name(pilot.destination)}</Copy><Copy>{date(pilot.departure_at)} · {money(pilot.fare_iqd)}</Copy>
      <Button title={say('شوف الرحلة التجريبية','Find the academic trip')} disabled={a.busy} press={()=>{
        setFrom(pilot.origin);setTo(pilot.destination);setDay(pilot.day);void a.run(()=>find(pilot.origin,pilot.destination,pilot.day));
      }} />
    </Card>}
    <Notice {...a} />
    {places?.length===0&&<Copy>{t.emptyStops}</Copy>}
    {a.error && !places && <Button quiet title={t.retry} press={()=>void a.run(load)} />}
    {trips?.length===0&&<Copy>{t.emptyTrips}</Copy>}
    {trips?.map(trip=><Card key={trip.id}><Copy heading>{trip.operator}</Copy>
      <Copy>{trip.route} · {trip.vehicle}</Copy><Copy>{date(trip.departure_at)} → {date(trip.arrival_at)}</Copy>
      <Copy>{money(trip.fare_iqd)} · {trip.available} {say('مقعد متوفر','seats available')}</Copy><Button title={t.seats} disabled={!trip.available} press={()=>void a.run(()=>choose(trip))} />
      {chosen?.id===trip.id && <Card>
        {holding?.status==='held'?<>
          <Copy>{t.holdUntil} {date(holding.expires_at)}</Copy><Copy>{t.payOnBoard}</Copy>
          <Button title={t.confirm} disabled={a.busy} press={()=>void a.run(async()=>{
            const booked=await api<Booking>(`bookings/${holding.id}/confirm`,'POST');
            setHolding(booked); router.push({pathname:'/ticket/[id]',params:{id:booked.id}});
          })} />
          <Button quiet title={t.cancel} press={()=>void a.run(async()=>{
            await api(`bookings/${holding.id}/cancel`,'POST');keys.current.delete(`${trip.id}:${from?.id}:${to?.id}:${selected}`);await choose(trip);
          })} />
        </>:<>
          <Copy muted>{t.driver}</Copy>
          {[...new Set(seats.map(seat=>seat.row_number))].map(row=><View key={row} style={{flexDirection:'row',direction:'ltr',gap:5,flexWrap:'wrap'}}>
            {seats.filter(seat=>seat.row_number===row).map(seat=><Button key={seat.label} title={seat.label} quiet selected={selected===seat.label}
              disabled={!seat.available} press={()=>setSelected(selected===seat.label?'':seat.label)} />)}
          </View>)}
          {actor?<Button title={t.hold} disabled={!selected||a.busy} press={()=>void a.run(async()=>{
            const id=`${trip.id}:${from?.id}:${to?.id}:${selected}`;
            let key=keys.current.get(id);if(!key){key=Crypto.randomUUID();keys.current.set(id,key);}
            setHolding(await api('bookings/hold','POST',{tripId:trip.id,from:from?.id,to:to?.id,seat:selected,key}));
          })} />:<Button title={t.signIn} press={()=>router.push('/profile')} />}
        </>}
      </Card>}
    </Card>)}
  </Screen>;
}

export function LocationCard({id}:{id:string}) {
  const {t,date}=useUi();const [record,setRecord]=useState<Location>();
  useEffect(()=>{
    let open=true;let socket:WebSocket|undefined;
    const connect=async()=>{
      const initial=await api<Location>(`trips/${id}/location`);
      if(open)setRecord(initial);
      const grant=await api<{url:string|null; token:string}>(`trips/${id}/live`,'POST');
      if(!open||!grant.url)return;
      socket=new WebSocket(grant.url);
      socket.onopen=()=>socket?.send(JSON.stringify({token:grant.token}));
      socket.onmessage=event=>{if(open)setRecord(JSON.parse(String(event.data)));};
    };
    const update=()=>void connect().catch(()=>{if(open)setRecord(undefined);});
    update();
    const timer=setInterval(()=>{if(socket?.readyState!==WebSocket.OPEN)update();},12000);
    return()=>{open=false;clearInterval(timer);socket?.close();};
  },[id]);
  return <Card><Copy>{record?t[record.status]:t.offline}</Copy>
    {!!record?.sample&&<Copy>{record.sample.latitude.toFixed(5)}, {record.sample.longitude.toFixed(5)} · ±{Math.ceil(record.sample.accuracy_m)} m
      {' · '}{date(record.sample.recorded_at)}</Copy>}</Card>;
}

export function Trips() {return <BookingList />;}
export function Tickets() {return <BookingList tickets />;}
function BookingList({tickets=false}:{tickets?:boolean}) {
  const {actor,offline,ready}=useSession();const router=useRouter();const {t,rtl,date,money,say}=useUi();const a=useRun();
  const [items,setItems]=useState<Booking[]>();const [track,setTrack]=useState('');const [complaint,setComplaint]=useState('');
  const [complaintText,setComplaintText]=useState('');
  const load=async()=>{
    if(!actor)return;
    if(tickets&&offline){setItems(await savedTickets(actor.id));return;}
    let result: Booking[];
    try { result = await api<Booking[]>('bookings'); }
    catch (error) {
      if (tickets && mayUseOfflineTicket(error)) { setItems(await savedTickets(actor.id)); return; }
      setItems(undefined);
      throw error;
    }
    setItems(tickets ? result.filter(item => item.ticket_id) : result);
    for (const ticket of await savedTickets(actor.id)) {
      const updated = reconcileSavedTicket(ticket, result.find(booking => booking.id === ticket.id));
      if (!updated) await removeSavedTicket(actor.id, ticket.id);
      else if (updated.status !== ticket.status) await saveTicket(actor.id, updated);
    }
  };
  useFocusEffect(useCallback(()=>{void a.run(load);},[actor?.id,offline,tickets]));
  return <Screen title={tickets?t.tickets:t.trips}><Notice {...a} />
    {!ready?<Notice busy />:!actor?<Button title={t.signIn} press={()=>router.push('/profile')} />:<Button quiet title={t.refresh} press={()=>void a.run(load)} />}
    {actor&&items?.length===0&&<Copy>{tickets?t.noTickets:t.emptyBookings}</Copy>}
    {actor&&items?.map(item=><Card key={item.id}>
      <Copy heading>{rtl?item.board_ar:item.board_en} · {rtl?item.drop_ar:item.drop_en}</Copy>
      <Copy>{item.operator} · {date(item.departure_at)} · {t.seat} {item.seat_label}</Copy>
      <Copy>{t[item.status]} · {money(item.fare_iqd)}</Copy>
      {item.ticket_id&&<Button title={t.tickets} press={()=>router.push({pathname:'/ticket/[id]',params:{id:item.id}})} />}
      {!tickets&&!offline&&['held','confirmed'].includes(item.status)&&<Button quiet title={t.cancel} press={()=>void a.run(async()=>{
        await api(`bookings/${item.id}/cancel`,'POST');await removeSavedTicket(actor.id,item.id);await load();
      })} />}
      {!tickets&&!offline&&item.status==='held'&&<Button title={t.confirm} press={()=>void a.run(async()=>{
        await api(`bookings/${item.id}/confirm`,'POST');await load();
      })} />}
      {!tickets&&!offline&&['confirmed','boarded'].includes(item.status)&&<Button quiet title={t.track} press={()=>setTrack(track===item.id?'':item.id)} />}
      {track===item.id&&<LocationCard id={item.trip_id} />}
      {!tickets&&!offline&&<Button quiet title={t.report} press={()=>setComplaint(complaint===item.id?'':item.id)} />}
      {complaint===item.id&&<><Input label={t.report} multiline maxLength={2000} value={complaintText} onChangeText={setComplaintText} />
        <Button title={t.send} disabled={complaintText.trim().length<3} press={()=>void a.run(async()=>{
          await api(`bookings/${item.id}/complaints`,'POST',{text:complaintText});setComplaint('');setComplaintText('');
        },say('تم إرسال الشكوى.','Complaint sent.'))} /></>}
      {!tickets&&item.status==='completed'&&<><Copy>{t.rating}</Copy><View style={{flexDirection:rtl?'row-reverse':'row',gap:6}}>
        {[1,2,3,4,5].map(score=><Button key={score} quiet title={String(score)} press={()=>void a.run(
          ()=>api(`bookings/${item.id}/rating`,'POST',{score}),t.save+' ✓')} />)}
      </View></>}
    </Card>)}
  </Screen>;
}

export function TicketDetail() {
  const {id}=useLocalSearchParams<{id:string}>();const {actor,offline,ready}=useSession();const {t,rtl,date,say}=useUi();const a=useRun();
  const [ticket,setTicket]=useState<Ticket>();const [isSaved,setIsSaved]=useState(false);
  const load=async()=>{
    if(!actor||!uuid.safeParse(id).success)return;
    setTicket(undefined);setIsSaved(false);
    const cached=(await savedTickets(actor.id)).find(item=>item.id===id);
    if(!offline) {
      try {
        const current = await api<Ticket>(`bookings/${id}/ticket`);
        if (cached) await saveTicket(actor.id,current);
        setTicket(current);setIsSaved(!!cached);return;
      }
      catch(error){
        if (error instanceof ApiError && [401,403,404,410].includes(error.status)) await removeSavedTicket(actor.id,id);
        if (!mayUseOfflineTicket(error)) throw error;
      }
    }
    setTicket(cached);setIsSaved(!!cached);
  };
  useEffect(()=>{void a.run(load);},[id,actor?.id,offline]);
  return <Screen title={t.tickets}><Notice {...a} />
    {!ready&&<Notice busy />}
    {ready&&!ticket&&!a.busy&&<Copy>{t.noTickets}</Copy>}
    {ticket&&actor&&<Card><Copy heading>درب · DARB</Copy><Copy muted>{t.ticketReady}</Copy>
      <Copy>{rtl?ticket.board_ar:ticket.board_en} · {rtl?ticket.drop_ar:ticket.drop_en}</Copy>
      <Copy>{ticket.passenger} · {ticket.operator}</Copy>
      <Copy>{t.seat} {ticket.seat_label} · {date(ticket.departure_at)}</Copy><Copy>{t[ticket.status]}</Copy>
      <View accessibilityLabel={say('رمز التذكرة','Ticket QR code')} style={{alignSelf:'center',backgroundColor:'#fff',padding:12,borderRadius:10}}>
        <QRCode value={ticket.qr} size={192} />
      </View>
      <Copy muted>{t.receipt} · {ticket.id}</Copy>
      {isSaved?<Copy>{t.offlineTicket}</Copy>:<Button title={say('احفظ التذكرة بدون إنترنت','Save ticket for offline use')}
        press={()=>void a.run(async()=>{await saveTicket(actor.id,ticket);setIsSaved(true);},say('انحفظت التذكرة.','Ticket saved.'))} />}
    </Card>}
  </Screen>;
}

type GroupDetail={trips:{id:string;status:string;departure_at:string;attendance?:string}[];
  subscriptions:{id:string;ends_at:string;fare_iqd:number}[];stops:Place[];
  messages:{id:string;display_name:string;body:string}[]};
export function Groups() {
  const {actor}=useSession();const {t,money,date,say,rtl}=useUi();const a=useRun();const router=useRouter();
  const [groups,setGroups]=useState<Group[]>();const [open,setOpen]=useState<{id:string;data:GroupDetail}>();
  const [message,setMessage]=useState('');const [track,setTrack]=useState('');
  const [reported,setReported]=useState('');const [reason,setReason]=useState('');
  const load=async()=>setGroups(await api('groups'));
  const detail=async(id:string)=>setOpen({id,data:await api(`groups/${id}`)});
  useFocusEffect(useCallback(()=>{void a.run(load);},[actor?.id]));
  return <Screen title={t.groups} refresh={()=>void a.run(load)} refreshing={a.busy}><Notice {...a} /><Button quiet title={t.refresh} press={()=>void a.run(load)} />
    {groups?.length===0&&<Copy>{t.noGroups}</Copy>}
    {groups?.map(group=><Card key={group.id}><Copy heading>{group.name}</Copy><Copy>{group.operator} · {money(group.fare_iqd)} / {group.period_days} {say('يوم','days')}</Copy>
      {group.membership==='active'?<Button title={t.share} press={()=>void a.run(()=>detail(group.id))} />
        :group.membership==='requested'?<Copy>{say('بانتظار موافقة المشغّل','Waiting for operator approval')}</Copy>
        :actor?<Button title={t.join} press={()=>void a.run(async()=>{await api(`groups/${group.id}/join`,'POST');await load();})} />
        :<Button title={t.signIn} press={()=>router.push('/profile')} />}
      {open?.id===group.id&&<>
        <Copy>{open.data.stops.map(stop=>rtl?stop.name_ar:stop.name_en).join(' · ')}</Copy>
        {open.data.subscriptions.map(s=><Copy key={s.id}>{say('مدفوع لحد','Paid through')} {date(s.ends_at)} · {money(s.fare_iqd)}</Copy>)}
        {open.data.trips.map(trip=><Card key={trip.id}><Copy>{date(trip.departure_at)}</Copy><Button quiet title={t.track} press={()=>setTrack(track===trip.id?'':trip.id)} />
          {trip.status==='published'&&<Button quiet disabled={trip.attendance==='absent'} title={say('بلّغ عن غيابك','Report absence')} press={()=>void a.run(async()=>{
            await api(`groups/trips/${trip.id}/absent`,'POST');await detail(group.id);
          })} />}{track===trip.id&&<LocationCard id={trip.id} />}</Card>)}
        <Input label={say('رسالة للكروب','Group message')} value={message} onChangeText={setMessage} multiline maxLength={2000} />
        <Button title={t.send} disabled={message.trim().length<3} press={()=>void a.run(async()=>{
          await api(`groups/${group.id}/messages`,'POST',{text:message});setMessage('');await detail(group.id);
        })} />
        {open.data.messages.map(row=><Card key={row.id}><Copy>{row.display_name}</Copy><Copy>{row.body}</Copy>
          <Button quiet title={say('بلّغ عن الرسالة','Report message')} press={()=>setReported(reported===row.id?'':row.id)} />
          {reported===row.id&&<><Input label={say('السبب','Reason')} value={reason} onChangeText={setReason} />
            <Button title={t.send} disabled={reason.trim().length<3} press={()=>void a.run(async()=>{
              await api(`groups/messages/${row.id}/report`,'POST',{reason});setReason('');setReported('');
            },t.send+' ✓')} /></>}</Card>)}
      </>}
    </Card>)}
  </Screen>;
}
