import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvedAndroidRelease } from '../../apps/web/lib/android-release';
import mobileConfig, { validateAndroidRelease } from '../../apps/mobile/app.config';
import easConfig from '../../apps/mobile/eas.json';
import { proxy } from '../../packages/ui-web/src/proxy';

test('Android release metadata requires an Expo APK URL and artifact and signer fingerprints', () => {
  const metadata = {url:'https://expo.dev/artifacts/eas/test-only-artifact.apk',
    applicationId:'com.darb.transport',version:'1.0.0',sha256:'a'.repeat(64),signingSha256:'b'.repeat(64)};
  assert.deepEqual(approvedAndroidRelease(JSON.stringify(metadata)),metadata);
  assert.equal(approvedAndroidRelease(undefined),null);
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,url:'https://cdn.invalid/darb.apk'})),null);
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,url:metadata.url.replace('.apk','.aab')})),null);
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,url:metadata.url+'?token=test'})),null);
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,applicationId:'com.example.other'})),null);
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,signingSha256:'bad'})),null);
  const screenshots = {ar:'/android-screenshots/1.0.0-ar.webp',en:'https://unrelated.invalid/sample.webp'};
  assert.deepEqual(approvedAndroidRelease(JSON.stringify({...metadata,screenshots}))?.screenshots,{ar:screenshots.ar});
  assert.equal(approvedAndroidRelease(JSON.stringify({...metadata,screenshots:{ar:'/android-screenshots/0.1.0-ar.webp'}}))?.screenshots,undefined);
});

test('signed Android release requires public HTTPS API and pins DARB’s project and package', () => {
  const env = {EXPO_PUBLIC_API_URL:'https://darb.example.com/v1/',DARB_ANDROID_PACKAGE:'com.darb.transport'};
  assert.doesNotThrow(()=>validateAndroidRelease(env));
  assert.throws(()=>validateAndroidRelease({...env,EXPO_PUBLIC_API_URL:'http://localhost:4000/v1'}),/HTTPS/);
  assert.throws(()=>validateAndroidRelease({...env,DARB_ANDROID_PACKAGE:''}),/DARB_ANDROID_PACKAGE/);
  assert.throws(()=>validateAndroidRelease({...env,DARB_ANDROID_PACKAGE:'com.example.other'}),/DARB_ANDROID_PACKAGE/);
  assert.throws(()=>validateAndroidRelease({...env,EXPO_OWNER:'another-owner'}),/dedicated DARB Expo project/);
  assert.throws(()=>validateAndroidRelease({...env,EXPO_PROJECT_ID:'9c1be8b9-189b-4367-aa7f-83bf6f486228'}),/dedicated DARB Expo project/);
  const config = mobileConfig({ config: { name: 'DARB', slug: 'darb' } });
  assert.equal(config.android?.package,'com.darb.transport');
  assert.equal(config.owner,'hhnhhnii-uxs-team');
  assert.equal(config.extra?.eas?.projectId,'e8a823d1-f90d-41ad-aaab-5b9d94822e03');
  assert.equal(config.scheme,'darb');
  for (const profile of [easConfig.build.apk,easConfig.build.production]) {
    assert.equal(profile.env.DARB_ANDROID_PACKAGE,config.android?.package);
    assert.equal(profile.android.credentialsSource,'remote');
  }
  assert.equal(easConfig.build.apk.android.buildType,'apk');
  assert.equal(easConfig.build.production.android.buildType,'app-bundle');
});

test('production proxy requires exact host and origin and sends a Secure host-only cookie', async context => {
  const vars={VERCEL:'1',VERCEL_ENV:'production',API_INTERNAL_URL:'https://backend.example.com/v1/',
    APP_ORIGIN:'https://darb.example.com',DARB_GATEWAY_KEY:'isolated-gateway-test'};
  const originals=Object.fromEntries(Object.keys(vars).map(name=>[name,process.env[name]]));
  Object.assign(process.env,vars);
  try {
    const mock=context.mock.method(globalThis,'fetch',async()=>Response.json({
      token:'a'.repeat(43), actor:{id:'test'}, expiresAt:new Date(Date.now()+60_000).toISOString(),
    }));
    const request=(host:string, origin:string)=>new Request('https://darb.example.com/api/auth/login',{
      method:'POST',headers:{Host:host,Origin:origin,'Content-Type':'application/json'},body:'{}',
    });
    const success=await proxy(request('darb.example.com','https://darb.example.com'),['auth','login'],'web');
    assert.equal(success.status,200);
    const cookie=success.headers.get('Set-Cookie')!;
    assert.match(cookie,/^__Host-darb-session=/);
    assert.match(cookie,/Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
    assert.doesNotMatch(cookie,/Domain=/i);
    assert.equal((await proxy(request('darb.example.com','https://foreign.invalid'),['auth','login'],'web')).status,403);
    assert.equal((await proxy(request('another.example.com','https://darb.example.com'),['auth','login'],'web')).status,503);
    assert.equal(mock.mock.callCount(),1);
  } finally {
    for(const [name,value] of Object.entries(originals)) {
      if(value===undefined)delete process.env[name];else process.env[name]=value;
    }
  }
});
