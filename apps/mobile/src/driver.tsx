import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import * as Picker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { baghdadDay, uuid } from '@darb/shared';
import { api } from './session';
import { activeGpsMode, queueGps, startGps, stopGps } from './gps';
import { Button, Card, Copy, Input, Notice, Screen, useRun, useUi } from './ui';

type DriverTrip={id:string;status:string;name:string;operator:string;departure_at:string;group_id:string|null};
type Detail={stops:{name_ar:string;name_en:string;offset_minutes:number}[];
  manifest:{id:string;display_name:string;status:string|null;seat_label?:string}[]};
type Org={id:string;name:string;roles:string[]};

export function Driver() {
  const {t,rtl,say,date}=useUi();const a=useRun();
  const [items,setItems]=useState<DriverTrip[]>();const [trip,setTrip]=useState<DriverTrip>();const [detail,setDetail]=useState<Detail>();
  const [share,setShare]=useState<'background'|'foreground'|'denied'>();
  const [camera,setCamera]=useState<'scan'|'photo'>();
  const [permission,requestCamera]=useCameraPermissions();
  const [parked,setParked]=useState(false);const [cash,setCash]=useState(false);const [report,setReport]=useState('');const [org,setOrg]=useState<Org>();
  const [orgs,setOrgs]=useState<Org[]>();const [expiry,setExpiry]=useState('');const [moving,setMoving]=useState(false);
  const cameraRef=useRef<CameraView>(null);const scanned=useRef(false);
  const load=async()=>setItems(await api('driver/trips'));
  const open=async(value:DriverTrip)=>{
    const next=await api<Detail>(`driver/trips/${value.id}`);
    setDetail(next);setTrip(value);
  };
  useEffect(()=>{void a.run(load);},[]);
  useEffect(() => {
    if (trip?.status !== 'active') { setShare(undefined); return; }
    let active = true;
    const refresh = () => void activeGpsMode(trip.id).then(mode => { if (active) setShare(mode); }).catch(() => undefined);
    refresh();
    const resume = AppState.addEventListener('change', next => { if (next === 'active') refresh(); });
    let connected = true;
    const cancel = NetInfo.addEventListener(state => {
      const available = state.isConnected !== false && state.isInternetReachable !== false;
      if (available && !connected) void queueGps([]).catch(() => undefined);
      connected = available;
    });
    return () => { active = false; resume.remove(); cancel(); };
  }, [trip?.id,trip?.status]);
  useEffect(()=>{
    if(share!=='foreground'&&share!=='background')return;
    let open=true;let watch:Location.LocationSubscription|undefined;
    void Location.watchPositionAsync({accuracy:Location.Accuracy.Balanced,timeInterval:8000,distanceInterval:15},point=>{
      setMoving((point.coords.speed??0)>2);
      if(share==='foreground')void queueGps([point]).catch(()=>undefined);
    }).then(sub=>{if(open)watch=sub;else sub.remove();},()=>{if(share==='foreground')setShare('denied');});
    return()=>{open=false;watch?.remove();};
  },[share]);
  useEffect(()=>{if(moving){setCamera(undefined);setParked(false);}},[moving]);
  const sharing=async(id:string)=>setShare(await startGps(id));
  const useCamera=async(kind:'scan'|'photo')=>{
    if(moving||!parked)return;
    const access=permission?.granted?permission:await requestCamera();
    if(!access.granted){setCamera(undefined);return;}
    scanned.current=false;setCamera(kind);
  };
  const upload=async(uri:string,name:string)=>{
    if(!org)return;
    const file=new File(uri);
    if(file.size>3*1024*1024)throw new Error('file too large');
    await api(`operator/organizations/${org.id}/documents`,'POST',{name,data:await file.base64(),expiresOn:expiry||undefined});
    setCamera(undefined);
  };
  return <Screen title={t.driver} refresh={()=>void a.run(load)} refreshing={a.busy && !trip}><Notice {...a} />
    <Copy muted>{say('استخدم أدوات الرحلة والتذاكر فقط عندما يكون الباص متوقفاً بأمان.','Use trip and ticket controls only while the bus is safely parked.')}</Copy>
    <Button quiet title={t.refresh} press={()=>void a.run(load)} />
    {items?.length===0&&<Copy>{say('ماكو رحلات مخصصة إلك.','No assigned trips.')}</Copy>}
    {items?.map(item=><Button key={item.id} quiet selected={trip?.id===item.id} title={item.name+' · '+date(item.departure_at)}
      press={()=>void a.run(()=>open(item))} />)}
    {trip&&<Card><Copy heading>{trip.name}</Copy><Copy>{trip.operator} · {date(trip.departure_at)}</Copy>
      <Button quiet selected={parked} disabled={moving} title={say('الباص متوقف بأمان','Bus is safely parked')} press={()=>setParked(!parked)} />
      {trip.status==='published'&&<Button title={say('ابدأ الرحلة','Start trip')} disabled={!parked||a.busy} press={()=>void a.run(async()=>{
        await api(`driver/trips/${trip.id}/start`,'POST');setTrip({...trip,status:'active'});await load();
      })} />}
      {trip.status==='active'&&<>
        {!share && <Copy muted>{say('مشاركة الموقع متوقفة','Location sharing is off')}</Copy>}
        <Button title={say('شارك موقع الرحلة','Share trip location')} disabled={!parked||a.busy||share==='background'||share==='foreground'}
          press={()=>void a.run(()=>sharing(trip.id))} />
        {share&&<Copy>{share==='background'?say('مشاركة الموقع مفعّلة في الخلفية.','Background location sharing is on.')
          :share==='foreground'?say('المشاركة تعمل والشاشة مفتوحة.','Location is shared while this screen is open.')
          :say('اسمح بالوصول للموقع من إعدادات الجهاز.','Allow location access in your device settings.')}</Copy>}
        {share==='denied'&&<Button quiet title={say('افتح إعدادات الجهاز','Open device settings')} press={()=>void a.run(()=>Linking.openSettings())} />}
        {(share==='background'||share==='foreground')&&<Button quiet title={say('أوقف مشاركة الموقع','Stop sharing location')}
          disabled={!parked} press={()=>void a.run(async()=>{await stopGps();setShare(undefined);})} />}
        <Button quiet title={say('أنه الرحلة','End trip')} disabled={!parked||a.busy} press={()=>void a.run(async()=>{
          await api(`driver/trips/${trip.id}/end`,'POST');await stopGps();setShare(undefined);setCamera(undefined);setTrip(undefined);setParked(false);await load();
        })} />
        {!trip.group_id&&<>
          <Button quiet selected={cash} title={say('تم استلام الأجرة أو التذكرة مجانية','Fare received or the ticket is free')} disabled={!parked} press={()=>setCash(!cash)} />
          <Button title={say('امسح رمز التذكرة','Scan ticket QR')} disabled={!parked||!cash||a.busy} press={()=>void a.run(()=>useCamera('scan'))} />
        </>}
      </>}
      {detail?.stops.map(stop=><Copy key={stop.offset_minutes}>{rtl?stop.name_ar:stop.name_en} · {stop.offset_minutes} {say('د','min')}</Copy>)}
      {parked&&!moving&&<><Copy heading>{say('قائمة الركاب','Passenger manifest')}</Copy>
        {detail && <Copy muted>{say('صعد للباص','Boarded')} {detail.manifest.filter(item=>item.status==='boarded').length} / {detail.manifest.length}</Copy>}
        {detail?.manifest.map(item=><Card key={item.id}><Copy>{item.display_name} {item.seat_label?' · '+item.seat_label:''}</Copy>
          {item.status&&<Copy>{item.status==='boarded'?t.boarded:item.status==='confirmed'?t.confirmed:say('غياب مسجل','Absence recorded')}</Copy>}
          {trip.group_id&&trip.status==='active'&&item.status!=='boarded'&&<Button quiet title={say('تأكيد الصعود','Confirm boarding')} press={()=>void a.run(async()=>{
            await api(`driver/trips/${trip.id}/attendance/${item.id}`,'POST');await open(trip);
          })} />}</Card>)}
        {trip.group_id&&<Button quiet title={say('أرسل تنبيهاً للكروب','Post group announcement')} disabled={a.busy||report.trim().length<3} press={()=>void a.run(async()=>{
          await api(`groups/${trip.group_id}/messages`,'POST',{text:report});setReport('');
        },t.send+' ✓')} />}
        <Input label={say('تفاصيل التأخير أو الحادث','Delay or incident details')} value={report} onChangeText={setReport} multiline maxLength={2000} />
        {(['delay','incident'] as const).map(kind=><Button key={kind} quiet disabled={a.busy||report.trim().length<3}
          title={kind==='delay'?say('بلّغ عن تأخير','Report delay'):say('بلّغ عن حادث','Report incident')} press={()=>void a.run(async()=>{
            await api(`driver/trips/${trip.id}/incidents`,'POST',{kind,text:report});setReport('');
          },t.send+' ✓')} />)}
      </>}
    </Card>}
    <Button quiet title={say('مستندات المشغّل','Operator documents')} press={()=>void a.run(async()=>setOrgs(
      (await api<Org[]>('operator/organizations')).filter(item=>item.roles.some(role=>role!=='driver'))))} />
    {orgs?.map(item=><Button key={item.id} quiet title={item.name} selected={item.id===org?.id} press={()=>setOrg(item)} />)}
    {org&&<Card>
      <Input label={say('تاريخ انتهاء المستند','Document expiry')+' ('+baghdadDay()+')'} value={expiry} onChangeText={setExpiry} />
      <Button title={say('اختار ملف صورة','Choose an image file')} press={()=>void a.run(async()=>{
        const result=await Picker.getDocumentAsync({type:['image/png','image/jpeg'],copyToCacheDirectory:true});
        const asset=result.assets?.[0];if(asset)await upload(asset.uri,asset.name);
      },t.save+' ✓')} />
      <Button quiet selected={parked} title={say('الجهاز في مكان آمن للتصوير','Ready to take a photo safely')} press={()=>setParked(!parked)} />
      <Button title={say('صوّر المستند','Take document photo')} disabled={!parked} press={()=>void a.run(()=>useCamera('photo'))} />
    </Card>}
    {permission&&!permission.granted&&!permission.canAskAgain&&<Copy>{say('فعّل الكاميرا من إعدادات الجهاز.','Enable the camera in device settings.')}</Copy>}
    {camera&&parked&&!moving&&<Card><View style={styles.capture}><CameraView ref={cameraRef} style={StyleSheet.absoluteFill}
      barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={camera==='scan'?event=>{
        if(scanned.current||!trip||!event.data.startsWith('darb-ticket:')||!uuid.safeParse(event.data.slice(12)).success)return;
        scanned.current=true;setCamera(undefined);setCash(false);
        void a.run(async()=>{await api(`driver/trips/${trip.id}/scan`,'POST',{qr:event.data,receivedPayment:cash});await open(trip);},t.boarded);
      }:undefined} /></View>
      {camera==='photo'&&<Button title={t.save} press={()=>void a.run(async()=>{
        const photo=await cameraRef.current?.takePictureAsync({quality:.6});if(photo)await upload(photo.uri,'verification.jpg');
      },t.save+' ✓')} />}
      <Button quiet title={t.close} press={()=>setCamera(undefined)} />
    </Card>}
  </Screen>;
}
const styles=StyleSheet.create({capture:{height:270,borderRadius:12,overflow:'hidden'}});
