import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { api, useSession } from './session';
import { stopGps } from './gps';
import { Button, Card, Copy, Input, Notice, Screen, useRun, useUi } from './ui';

type AlertItem={id:string;kind:string;created_at:string;read_at:string|null};
type Device={id:string;device_name:string;created_at:string};
type Invitation={id:string;name:string;role:string};

export function Profile() {
  const session=useSession();const {actor}=session;const router=useRouter();
  const {t,say,date}=useUi();const a=useRun();
  const [mode,setMode]=useState<'login'|'register'|'recover'>('login');const [mfa,setMfa]=useState(false);
  const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [name,setName]=useState('');
  const [code,setCode]=useState('');const [token,setToken]=useState('');const [phone,setPhone]=useState('');
  const [items,setItems]=useState<AlertItem[]>([]);const [devices,setDevices]=useState<Device[]>();
  const [invites,setInvites]=useState<Invitation[]>([]);
  const [drivers,setDrivers]=useState(false);
  const [operator,setOperator]=useState(false);
  useEffect(()=>{setName(actor?.displayName??'');setPhone(actor?.phone??'');setDrivers(false);setOperator(false);},[actor?.id]);
  const verified=!!actor&&(actor.emailVerified||actor.phoneVerified);
  useEffect(()=>{
    if(verified)void api<unknown[]>('driver/trips').then(result=>setDrivers(result.length>0),()=>undefined);
    if(verified)void api<{roles:string[]}[]>('operator/organizations').then(
      groups=>setOperator(groups.some(group=>group.roles.some(role=>role!=='driver'))),()=>undefined);
  },[verified,actor?.id]);
  const done=say('تم حفظ التغيير.','Changes saved.');
  const labels:Record<string,string>={
    ticket_issued:t.ticketReady,trip_active:t.live,trip_completed:say('الرحلة انتهت','Trip completed'),
    trip_delayed:say('الرحلة تأخرت','Trip delayed'),trip_incident:say('تحديث عن الرحلة','Trip update'),
    subscription_renewed:say('اشتراكك تجدّد','Subscription renewed'),
  };
  return <Screen title={t.profile}><Button quiet title={t.language} press={session.changeLocale} />
    <Notice {...a} busy={a.busy||!session.ready} />
    {session.offline&&<Card><Copy>{t.unavailable}</Copy><Button quiet title={t.retry} press={()=>void a.run(session.refresh)} /></Card>}
    {session.ready&&!actor&&<Card>
      <Button quiet selected={mode==='login'} title={t.signIn} press={()=>setMode('login')} />
      <Button quiet selected={mode==='register'} title={t.register} press={()=>setMode('register')} />
      <Button quiet selected={mode==='recover'} title={t.recovery} press={()=>setMode('recover')} />
      {mode==='register'&&<Input label={t.name} value={name} onChangeText={setName} autoComplete="name" />}
      <Input label={t.email} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      {mode==='recover'&&<><Button title={t.send} press={()=>void a.run(()=>api('auth/recover','POST',{email}),
        say('إذا البريد مسجل، يوصلك رمز الاسترجاع.','If the email is registered, you’ll receive a recovery code.'))} />
        <Input label={t.code} value={token} onChangeText={setToken} autoCapitalize="none" maxLength={43} /></>}
      <Input label={mode==='recover'?t.newPassword:t.password} value={password} onChangeText={setPassword}
        autoComplete={mode==='login'?'current-password':'new-password'} maxLength={128} secureTextEntry />
      {mode==='login'&&mfa&&<Input label={t.code} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />}
      <Button title={mode==='login'?t.signIn:mode==='register'?t.register:t.save} disabled={a.busy} press={()=>void a.run(async()=>{
        if(mode==='recover'){await api('auth/reset','POST',{token,password});setMode('login');setPassword('');return;}
        try {await session.signIn(`auth/${mode}`,{email,password,displayName:name,code:code||undefined,device:`DARB ${Platform.OS}`});setPassword('');setCode('');}
        catch(error){if(error instanceof Error&&error.message==='mfa_required')setMfa(true);throw error;}
      },mode==='recover'?done:undefined)} />
    </Card>}
    {actor&&<>
      <Card><Copy>{actor.email}</Copy><Input label={t.name} value={name} onChangeText={setName} maxLength={120} />
        <Button title={t.save} press={()=>void a.run(async()=>{await api('auth/me','PATCH',{displayName:name});await session.refresh();},done)} />
      </Card>
      {!actor.emailVerified&&<Card><Copy heading>{t.verifyEmail}</Copy>
        <Button quiet title={t.send} press={()=>void a.run(()=>api('auth/email/send','POST'),t.send+' ✓')} />
        <Input label={t.code} value={token} onChangeText={setToken} autoCapitalize="none" maxLength={43} />
        <Button title={t.verifyEmail} press={()=>void a.run(async()=>{await api('auth/email/verify','POST',{token});setToken('');await session.refresh();},done)} />
      </Card>}
      <Card><Copy heading>{t.verifyPhone}</Copy><Input label={t.phone} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Button quiet title={t.send} press={()=>void a.run(()=>api('auth/phone/send','POST',{phone}),t.send+' ✓')} />
        <Input label={t.code} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
        <Button title={t.verifyPhone} press={()=>void a.run(async()=>{await api('auth/phone/verify','POST',{phone,code});setCode('');await session.refresh();},done)} />
      </Card>
      {(drivers||operator)&&<Button title={drivers?t.driver:say('مستندات المشغّل','Operator documents')} press={()=>router.push('/driver')} />}
      <Card><Copy heading>{say('الإشعارات والدعوات','Notifications and invitations')}</Copy>
        <Button quiet title={t.refresh} press={()=>void a.run(async()=>{
          setItems(await api('notifications'));if(verified)setInvites(await api('operator/invitations'));
        })} />
        {verified&&<Button quiet title={say('تفعيل إشعارات الجهاز','Enable push notifications')} press={()=>void a.run(async()=>{
          const projectId=Constants.easConfig?.projectId??Constants.expoConfig?.extra?.eas?.projectId;
          if(!projectId)throw new Error('EAS project is not configured');
          if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('trips',{name:say('الرحلات','Trips'),importance:Notifications.AndroidImportance.DEFAULT});
          const permission=await Notifications.requestPermissionsAsync();
          if(!permission.granted){return;}
          const push=await Notifications.getExpoPushTokenAsync({projectId});await api('notifications/devices','POST',{token:push.data});
        })} />}
        {items.map(item=><Card key={item.id}><Copy>{labels[item.kind]??say('تحديث','Update')} · {date(item.created_at)}</Copy>
          {!item.read_at&&<Button quiet title={say('تعليم كمقروء','Mark as read')} press={()=>void a.run(async()=>{
            await api(`notifications/${item.id}`,'PATCH');setItems(await api('notifications'));
          })} />}</Card>)}
        {invites.map(invite=><Card key={invite.id}><Copy>{invite.name} · {invite.role}</Copy>
          <Button title={say('اقبل الدعوة','Accept invitation')} press={()=>void a.run(async()=>{
            await api(`operator/invitations/${invite.id}/accept`,'POST');setInvites(await api('operator/invitations'));
          })} /></Card>)}
      </Card>
      <Card><Button quiet title={t.devices} press={()=>void a.run(async()=>setDevices(await api('auth/sessions')))} />
        {devices?.map(device=><Card key={device.id}><Copy>{device.device_name} · {date(device.created_at)}</Copy>
          {device.id!==actor.sessionId&&<Button quiet title={t.signOut} press={()=>void a.run(async()=>{
            await api(`auth/sessions/${device.id}`,'DELETE');setDevices(await api('auth/sessions'));
          },done)} />}</Card>)}
      </Card>
      <Button quiet title={t.signOut} press={()=>void a.run(async()=>{await stopGps();await session.signOut();setDevices(undefined);setItems([]);setInvites([]);})} />
    </>}
  </Screen>;
}
