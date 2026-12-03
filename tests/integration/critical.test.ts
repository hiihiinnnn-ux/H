import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { baghdadDay, queryString, type BabilPilot, type Booking, type Credentials, type Group, type Place, type Seat, type Ticket, type Trip } from '../../packages/shared/src';
import { createApi } from '../../apps/api/src/app';
import { babil } from '../../apps/api/src/babil';
import { seedBabil } from '../../apps/api/src/babil-seed';
import { seal } from '../../apps/api/src/crypto';
import { reconcileElectronicEvent, type ElectronicPaymentProvider, type PaymentEvent } from '../../apps/api/src/payments';
import { cleanup, materializeTrips } from '../../apps/worker/src/maintenance';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must name a disposable database ending in _test');
}
process.env.DATABASE_URL = testUrl;
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.TRUST_PROXY_HOPS = '1';
delete process.env.S3_BUCKET;
let runtime: Awaited<ReturnType<typeof createApi>>;
let base: string;
const suffix = randomUUID().slice(0,8);
const password = 'Isolated integration password 2026';

async function request(path:string, method='GET', body?:unknown, token?:string) {
  const octets = randomBytes(3);
  const response=await fetch(`${base}/v1/${path}`,{method,headers:{
    'X-Forwarded-For': `10.${octets[0]}.${octets[1]}.${octets[2]}`,
    ...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),
  },body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,payload:await response.json()};
}
async function ok<T>(path:string,method='GET',body?:unknown,token?:string):Promise<T> {
  const response=await request(path,method,body,token);
  assert.ok(response.status>=200&&response.status<300, `${method} ${path}: ${response.status} ${JSON.stringify(response.payload)}`);
  return response.payload;
}
async function account(label:string, verified=true) {
  const email=`${label}.${suffix}@fixture.invalid`;
  const result=await ok<Credentials>('auth/register','POST',{displayName:`Fixture ${label}`,email,password,device:'Integration test'});
  if(verified) await runtime.db.pool.query('UPDATE accounts SET email_verified_at=now() WHERE id=$1',[result.actor.id]);
  return result;
}
async function privileged(label:string,role:string) {
  const user=await account(label);
  const secret=randomBytes(20);
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const calculated=createHmac('sha1',secret).update(counter).digest();
  const code=String((calculated.readUInt32BE(calculated[19]!&15)&0x7fffffff)%1_000_000).padStart(6,'0');
  await runtime.db.pool.query('UPDATE accounts SET mfa_secret=$2 WHERE id=$1',[user.actor.id,seal(secret)]);
  await runtime.db.pool.query('INSERT INTO platform_grants VALUES ($1,$2)',[user.actor.id,role]);
  const input={email:user.actor.email,password,device:'Privileged test'};
  assert.equal((await request('auth/login','POST',input)).payload.code,'mfa_required');
  const login=await ok<Credentials>('auth/login','POST',{...input,code});
  assert.equal(login.actor.mfa,true);
  assert.equal((await request('auth/login','POST',{...input,code})).payload.code,'invalid_code');
  return { prior:user, login };
}
before(async()=>{
  runtime=await createApi(true);
  await runtime.app.listen(0,'127.0.0.1');
  base=await runtime.app.getUrl();
});
after(async()=>{ if(runtime)await runtime.close(); });

test('Babil pilot seeds once, restricts discovery and booking, and verifies real boarding', async () => {
  const passwords = { owner: `${password} owner`, driver: `${password} driver`, passenger: `${password} passenger` };
  const [first, retry] = await Promise.all([seedBabil(runtime.db, passwords), seedBabil(runtime.db, passwords)]);
  assert.equal(first, retry);
  const login = async (role: keyof typeof passwords) => (await ok<Credentials>('auth/login', 'POST', {
    email: `${role}.babil@academic.darb.invalid`, password: passwords[role], device: 'Babil integration test',
  })).token;
  const [passenger, owner, driver] = await Promise.all([login('passenger'),login('owner'),login('driver')]);
  const outside = await account('babil-outsider');
  const {pilot} = await ok<{pilot:BabilPilot}>('trips/academic-babil','GET',undefined,passenger);
  assert.equal(pilot.day, first);
  assert.equal(pilot.fare_iqd, 2000);
  assert.equal(new Date(pilot.departure_at).toISOString().slice(11,16), '04:30');
  assert.equal((await request('trips/academic-babil')).status, 401);
  assert.deepEqual(await ok('trips/academic-babil','GET',undefined,outside.token), {pilot:null});
  assert.ok(!(await ok<Place[]>('stops')).some(stop => stop.id === pilot.origin.id));
  assert.ok((await ok<Place[]>('stops','GET',undefined,passenger)).some(stop => stop.id === pilot.origin.id));
  const segment = {from:pilot.origin.id,to:pilot.destination.id};
  const search = `trips?${queryString({...segment,date:pilot.day})}`;
  const inventory = `trips/${pilot.id}/seats?${queryString(segment)}`;
  assert.deepEqual(await ok(search,'GET',undefined,outside.token), []);
  assert.equal((await request(inventory,'GET',undefined,outside.token)).status, 404);
  const trips = await ok<Trip[]>(search,'GET',undefined,passenger);
  assert.equal(trips.length, 1);
  assert.equal(trips[0]?.available, 24);
  const seats = await ok<Seat[]>(inventory,'GET',undefined,passenger);
  const payload = {...segment,tripId:pilot.id,seat:seats[0]?.label,key:randomUUID()};
  assert.equal((await request('bookings/hold','POST',payload,outside.token)).status, 404);
  const held = await ok<Booking>('bookings/hold','POST',payload,passenger);
  const confirmed = await ok<Booking>(`bookings/${held.id}/confirm`,'POST',undefined,passenger);
  assert.equal(confirmed.status, 'confirmed');
  const ticket = await ok<Ticket>(`bookings/${held.id}/ticket`,'GET',undefined,passenger);
  assert.equal((await request(`bookings/${held.id}/ticket`,'GET',undefined,outside.token)).status, 404);
  assert.ok(!(await ok<Group[]>('groups')).some(group => group.id === babil.group));
  assert.equal((await request(`groups/${babil.group}/join`,'POST',undefined,outside.token)).status, 404);
  assert.deepEqual(await ok(`groups/${babil.group}/join`,'POST',undefined,passenger), {status:'active'});
  const group = await ok<{stops:Place[];trips:unknown[]}>(`groups/${babil.group}`,'GET',undefined,passenger);
  assert.deepEqual(group.stops.map(stop => stop.id), [babil.hillah,babil.university]);
  assert.ok(group.trips.length);
  const operated = await ok<{trips:{id:string;reservations:number}[]}>(`operator/organizations/${babil.organization}`,'GET',undefined,owner);
  assert.equal(Number(operated.trips.find(row => row.id === pilot.id)?.reservations), 1);
  assert.equal((await request('admin/review','POST',{reason:'Unauthorized academic actor'},owner)).status, 403);
  const regulator = await privileged('babil-reviewer', 'regulatory');
  const regulation = await ok<{operations:unknown[]}>('admin/review','POST',{reason:'Controlled academic pilot audit'},regulator.login.token);
  assert.ok(regulation.operations.length);
  const assigned = await ok<{manifest:{id:string}[]}>(`driver/trips/${pilot.id}`,'GET',undefined,driver);
  assert.deepEqual(assigned.manifest.map(record => record.id), [held.id]);
  // Advance this fixture to the existing start window in the disposable database.
  await runtime.db.pool.query("UPDATE trips SET departure_at=now()+interval '10 minutes' WHERE id=$1", [pilot.id]);
  await ok(`driver/trips/${pilot.id}/start`,'POST',undefined,driver);
  try {
    await ok(`driver/trips/${pilot.id}/scan`,'POST',{qr:ticket.qr,receivedPayment:true},driver);
    assert.equal((await request(`driver/trips/${pilot.id}/scan`,'POST',{qr:ticket.qr,receivedPayment:true},driver)).status, 409);
  } finally {
    await ok(`driver/trips/${pilot.id}/end`,'POST',undefined,driver);
  }
});

test('health, OpenAPI, input validation, credentials and revocation',async()=>{
  assert.deepEqual(await ok('health'),{status:'ok'});
  const spec=await ok<{paths:Record<string,unknown>}>('openapi.json');
  assert.ok(spec.paths['/v1/bookings/hold']);
  assert.ok(spec.paths['/v1/driver/trips/{id}/location']);
  const governors=await ok<{id:string;source_uri:string}[]>('geography/governorates');
  assert.equal(governors.length,19);
  assert.ok(governors.find(row=>row.id==='darb-halabja')?.source_uri.startsWith('https://moj.gov.iq/'));
  const districts=await ok<{coverage:string;districts:unknown[]}>('geography/district-reference');
  assert.equal(districts.coverage,'historical');
  assert.equal(districts.districts.length,101);
  const preflight=await fetch(`${base}/v1/auth/login`,{method:'OPTIONS',headers:{
    Origin:'https://unrelated.invalid','Access-Control-Request-Method':'POST',
  }});
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),null);
  assert.equal((await request('trips/not-id/seats')).status,400);
  assert.equal((await request('bookings')).status,401);
  const user=await account('new',false);
  assert.equal((await request('operator/organizations','POST',{name:'Fixture operator',kind:'company'},user.token)).status,403);
  assert.equal((await request('auth/login','POST',{email:user.actor.email,password:'wrong',device:'Integration test'})).status,401);
  const signedIn=await ok<Credentials>('auth/login','POST',{email:user.actor.email,password,device:'Second device'});
  await ok(`auth/sessions/${signedIn.actor.sessionId}`,'DELETE',undefined,user.token);
  assert.equal((await request('auth/me','GET',undefined,signedIn.token)).status,401);
  await ok('auth/logout','POST',undefined,user.token);
  assert.equal((await request('auth/me','GET',undefined,user.token)).status,401);
});

test('electronic adapter rejects bad signatures and mismatched amounts, and deduplicates verified events',async()=>{
  const signingKey=randomBytes(32);
  const provider:ElectronicPaymentProvider={
    name:'isolated_fixture',
    async createIntent(){throw Error('No network integration in the fixture');},
    async refund(){throw Error('No network integration in the fixture');},
    async reconcile(){throw Error('No network integration in the fixture');},
    async verifyEvent(raw,headers){
      const expected=createHmac('sha256',signingKey).update(raw).digest('hex');
      if(headers.get('x-fixture-signature')!==expected)throw Error('Invalid fixture signature');
      return JSON.parse(Buffer.from(raw).toString()) as PaymentEvent;
    },
  };
  const reference=randomUUID();
  await runtime.db.pool.query(`INSERT INTO payments (provider,provider_reference,amount_iqd,status)
    VALUES ($1,$2,5000,'pending')`,[provider.name,reference]);
  const event={id:randomUUID(),reference,amountIqd:5000,status:'confirmed'} as const;
  const handle=(value:PaymentEvent,valid=true)=>{
    const content=Buffer.from(JSON.stringify(value));
    const headers=new Headers({'x-fixture-signature':valid?createHmac('sha256',signingKey).update(content).digest('hex'):'invalid'});
    return runtime.db.transaction(tx=>reconcileElectronicEvent(tx,provider,content,headers));
  };
  await assert.rejects(handle(event,false),/Invalid fixture signature/);
  await assert.rejects(handle({...event,amountIqd:1}));
  const attempts=await Promise.all([handle(event),handle(event),handle(event)]);
  assert.equal(attempts.filter(outcome=>!outcome.duplicate).length,1);
  assert.equal(attempts.filter(outcome=>outcome.duplicate).length,2);
  assert.ok(attempts.every(outcome=>outcome.status==='confirmed'));
});

test('operator verification, tenant isolation, concurrent segment booking, ticket replay and GPS authorization',async()=>{
  const owner=await account('owner');
  const driver=await account('driver');
  const other=await account('other');
  const passengers=await Promise.all(Array.from({length:6}, (_,i)=>account('p'+i)));
  const reviewer=await privileged('reviewer','verification');
  const regulator=await privileged('regulator','regulatory');
  const org=await ok<{id:string}>('operator/organizations','POST',{name:`Fixture ${suffix}`,kind:'company'},owner.token);
  const orgPath=`operator/organizations/${org.id}`;
  assert.equal((await request(orgPath,'GET',undefined,other.token)).status,404);
  assert.equal((await request(orgPath+'/stops','POST',{nameAr:'محطة ثانية',nameEn:'Other stop'},other.token)).status,404);
  assert.equal((await request(orgPath+'/review','POST',undefined,owner.token)).status,409);
  assert.equal((await request(orgPath+'/documents','POST',{name:'private.png',data:'iVBORw0KGgo='},owner.token)).status,503);
  await runtime.db.pool.query(`INSERT INTO documents (organization_id,uploaded_by,object_key,source_name,content_type) VALUES ($1,$2,$3,'fixture.png','image/png')`,
    [org.id,owner.actor.id,`isolated-fixture/${suffix}`]);
  const review=await ok<{id:string}>(orgPath+'/review','POST',undefined,owner.token);
  assert.equal((await request('admin/review','POST',{reason:'Fixture access'},reviewer.prior.token)).status,403);
  const view=await ok<{reviews:unknown[];accounts:unknown[]}>('admin/review','POST',{reason:'Fixture oversight'},regulator.login.token);
  assert.deepEqual(view.reviews,[]);assert.deepEqual(view.accounts,[]);
  await ok(`admin/verify/organization/${review.id}`,'POST',{outcome:'verified',reason:'Reviewed integration fixture'},reviewer.login.token);
  const ids=await Promise.all(['East','Middle','West'].map((place,index)=>ok<{id:string}>(orgPath+'/stops','POST',
    {nameAr:`محطة ${index+1}`,nameEn:`Fixture ${place} ${suffix}`},owner.token)));
  const vehicle=await ok<{id:string}>(orgPath+'/vehicles','POST',{label:'Fixture bus',plate:suffix,seats:[{label:'A1',row:1,column:1}]},owner.token);
  const invitation=await ok<{id:string}>(orgPath+'/people','POST',{email:driver.actor.email,role:'driver'},owner.token);
  assert.equal((await request(`operator/invitations/${invitation.id}/accept`,'POST',undefined,other.token)).status,404);
  await ok(`operator/invitations/${invitation.id}/accept`,'POST',undefined,driver.token);
  const route=await ok<{id:string}>(orgPath+'/routes','POST',{name:'Fixture route',stops:ids.map((id,i)=>({stopId:id.id,offset:i*20}))},owner.token);
  const departure=new Date(Date.now()+20*60000);
  const trip=await ok<{id:string}>(orgPath+'/trips','POST',{routeId:route.id,vehicleId:vehicle.id,driverId:driver.actor.id,
    departureAt:departure.toISOString(),fareIqd:10000,payOnBoard:true},owner.token);
  assert.equal((await request(orgPath+`/trips/${trip.id}/publish`,'POST',undefined,owner.token)).status,409);
  await ok(`admin/verify/vehicle/${vehicle.id}`,'POST',{outcome:'verified',reason:'Fixture vehicle'},reviewer.login.token);
  await ok(`admin/verify/driver/${driver.actor.id}`,'POST',{organizationId:org.id,outcome:'verified',reason:'Fixture driver'},reviewer.login.token);
  await ok(orgPath+`/trips/${trip.id}/publish`,'POST',undefined,owner.token);
  const [east,middle,west]=ids.map(item=>item.id) as [string,string,string];
  const trips=await ok<{id:string;available:number}[]>(`trips?from=${east}&to=${middle}&date=${baghdadDay(departure)}`);
  assert.equal(trips.find(item=>item.id===trip.id)?.available,1);
  const attempts=passengers.slice(0,5).map(person=>({ person, body:{tripId:trip.id,from:east,to:middle,seat:'A1',key:randomUUID()} }));
  const burst=await Promise.all(attempts.map(({person,body})=>request('bookings/hold','POST',body,person.token)));
  const winners=burst.map((result,i)=>({result,attempt:attempts[i]!})).filter(({result})=>result.status===201);
  assert.equal(winners.length,1);
  assert.equal(burst.filter(result=>result.status===409&&result.payload.code==='seat_unavailable').length,4);
  const winner=winners[0]!;
  const booking=winner.result.payload as Booking;
  const token=winner.attempt.person.token;
  const retry=await ok<Booking>('bookings/hold','POST',winner.attempt.body,token);
  assert.equal(retry.id,booking.id);
  assert.equal((await request('bookings/hold','POST',{...winner.attempt.body,to:west},token)).payload.code,'idempotency_conflict');
  const adjacent=await ok<Booking>('bookings/hold','POST',{tripId:trip.id,from:middle,to:west,seat:'A1',key:randomUUID()},passengers[5]!.token);
  assert.notEqual(adjacent.id,booking.id);
  const confirmed=await Promise.all(Array.from({length:4},()=>ok<Booking>(`bookings/${booking.id}/confirm`,'POST',undefined,token)));
  assert.ok(confirmed[0]!.ticket_id);
  assert.equal(new Set(confirmed.map(item=>item.ticket_id)).size,1);
  const payments=await runtime.db.pool.query('SELECT id,status FROM payments WHERE booking_id=$1',[booking.id]);
  assert.equal(payments.rowCount,1);assert.equal(payments.rows[0].status,'pending');
  assert.equal((await request(`bookings/${booking.id}/ticket`,'GET',undefined,other.token)).status,404);
  const ticket=await ok<Ticket>(`bookings/${booking.id}/ticket`,'GET',undefined,token);
  assert.equal(ticket.qr,`darb-ticket:${ticket.ticket_id}`);
  assert.equal((await request(`trips/${trip.id}/location`,'GET',undefined,other.token)).status,404);
  assert.deepEqual(await ok(`trips/${trip.id}/location`,'GET',undefined,token),{status:'offline',sample:null});
  assert.equal((await request(`driver/trips/${trip.id}/start`,'POST',undefined,other.token)).status,404);
  await ok(`driver/trips/${trip.id}/start`,'POST',undefined,driver.token);
  const sample={id:randomUUID(),latitude:33.3,longitude:44.4,accuracy:10,recordedAt:new Date().toISOString()};
  assert.equal((await request(`driver/trips/${trip.id}/location`,'POST',{samples:[sample]},token)).status,404);
  assert.deepEqual(await ok(`driver/trips/${trip.id}/location`,'POST',{samples:[sample,sample]},driver.token),{inserted:1,ignored:1});
  await ok(`driver/trips/${trip.id}/location`,'POST',{samples:[{...sample,id:randomUUID(),latitude:30,recordedAt:new Date(Date.now()-1000).toISOString()}]},driver.token);
  const loc=await ok<{status:string;sample:{latitude:number}}>(`trips/${trip.id}/location`,'GET',undefined,token);
  assert.equal(loc.status,'live');assert.equal(loc.sample.latitude,33.3);
  const grant=await ok<{token:string}>(`trips/${trip.id}/live`,'POST',undefined,token);
  const connect=async (grantToken:string)=>new Promise<{kind:string;data?:string}>((resolve,reject)=>{
    const socket=new WebSocket(base.replace('http:','ws:')+'/v1/locations/live');
    const timeout=setTimeout(()=>{socket.close();reject(Error('WebSocket timeout'));},3500);
    socket.addEventListener('open',()=>socket.send(JSON.stringify({token:grantToken})));
    socket.addEventListener('message',event=>{clearTimeout(timeout);resolve({kind:'message',data:String(event.data)});socket.close();},{once:true});
    socket.addEventListener('close',()=>{clearTimeout(timeout);resolve({kind:'close'});},{once:true});
  });
  assert.equal(JSON.parse((await connect(grant.token)).data!).sample.latitude,33.3);
  assert.equal((await connect(grant.token)).kind,'close');
  assert.equal((await connect((await ok<{token:string}>(`trips/${trip.id}/live`,'POST',undefined,token)).token)).kind,'message');
  assert.equal((await request(`driver/trips/${trip.id}/scan`,'POST',{qr:ticket.qr,receivedPayment:false},driver.token)).payload.code,'cash_not_received');
  const boarding=await Promise.all(Array.from({length:2},()=>request(`driver/trips/${trip.id}/scan`,'POST',{qr:ticket.qr,receivedPayment:true},driver.token)));
  assert.equal(boarding.filter(result=>result.status===201).length,1);
  assert.equal(boarding.filter(result=>result.payload.code==='already_boarded').length,1);
  await ok(`driver/trips/${trip.id}/end`,'POST',undefined,driver.token);
  assert.equal((await request(`trips/${trip.id}/location`,'GET',undefined,token)).status,404);
  await ok(`bookings/${booking.id}/complaints`,'POST',{text:'Fixture complaint for support'},token);
  await ok(`bookings/${booking.id}/rating`,'POST',{score:5},token);
  const cash=await runtime.db.pool.query('SELECT status FROM payments WHERE booking_id=$1',[booking.id]);
  assert.equal(cash.rows[0].status,'confirmed');
  const group=await ok<{id:string}>(orgPath+'/groups','POST',{routeId:route.id,name:'Fixture university group',kind:'university',
    visibility:'public',capacity:1,periodDays:30,fareIqd:25000},owner.token);
  const joins=await Promise.all(attempts.map(({person})=>request(`groups/${group.id}/join`,'POST',undefined,person.token)));
  assert.equal(joins.filter(result=>result.payload.status==='active').length,1);
  assert.equal(joins.filter(result=>result.payload.code==='group_full').length,4);
  const member=attempts[joins.findIndex(result=>result.payload.status==='active')]!.person;
  const subscription=await ok<{id:string;ends_at:string}>(orgPath+`/groups/${group.id}`,'POST',{accountId:member.actor.id,action:'record_cash'},owner.token);
  const same=await ok<{id:string}>(orgPath+`/groups/${group.id}`,'POST',{accountId:member.actor.id,action:'record_cash'},owner.token);
  assert.equal(same.id,subscription.id);
  const renewal = { accountId:member.actor.id,action:'renew_cash',key:randomUUID(),paidUntil:subscription.ends_at };
  const renewalPath = orgPath+`/groups/${group.id}`;
  assert.equal((await request(renewalPath,'POST',renewal,other.token)).status,404);
  const receipts=await Promise.all([ok<{id:string;starts_at:string}>(renewalPath,'POST',renewal,owner.token),
    ok<{id:string;starts_at:string}>(renewalPath,'POST',renewal,owner.token)]);
  assert.equal(receipts[0].id,receipts[1].id);
  assert.notEqual(receipts[0].id,subscription.id);
  assert.equal(receipts[0].starts_at,subscription.ends_at);
  assert.equal((await request(renewalPath,'POST',{...renewal,key:randomUUID()},owner.token)).payload.code,'subscription_changed');
  const notifications=await ok<{kind:string}[]>('notifications','GET',undefined,member.token);
  assert.equal(notifications.filter(row=>row.kind==='subscription_renewed').length,1);
  assert.equal((await request(`groups/${group.id}`,'GET',undefined,other.token)).status,404);
  await ok(`groups/${group.id}/messages`,'POST',{text:'Fixture group announcement'},member.token);
  const upcoming=baghdadDay(new Date(Date.now()+24*3_600_000));
  const schedule=await ok<{id:string}>(orgPath+'/schedules','POST',{
    routeId:route.id,vehicleId:vehicle.id,driverId:driver.actor.id,groupId:group.id,
    weekdays:[0,1,2,3,4,5,6],departureLocal:'08:30',startsOn:upcoming,endsOn:upcoming,fareIqd:0,payOnBoard:false,
  },owner.token);
  await materializeTrips(runtime.db);
  await materializeTrips(runtime.db);
  const generated=await runtime.db.pool.query(`SELECT status,(departure_at AT TIME ZONE 'Asia/Baghdad')::time::text AS local_time
    FROM trips WHERE recurring_schedule_id=$1`,[schedule.id]);
  assert.deepEqual(generated.rows,[{status:'published',local_time:'08:30:00'}]);
  await runtime.db.pool.query("UPDATE location_updates SET received_at=now()-interval '8 days' WHERE trip_id=$1",[trip.id]);
  await cleanup(runtime.db,7);
  const history=await runtime.db.pool.query('SELECT 1 FROM location_updates WHERE trip_id=$1',[trip.id]);
  assert.equal(history.rowCount,0);
});
