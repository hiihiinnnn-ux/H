import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { baghdadDay, currency, direction, normalizeIraqiPhone } from '../../packages/shared/src/locale';
import { holdSeat, recurringInput, routeInput, samples } from '../../packages/shared/src/contracts';
import { passwordHash, passwordMatches, totpCounter } from '../../apps/api/src/crypto';
import { clientIp } from '../../apps/api/src/common';
import { ApiError } from '../../packages/shared/src/client';
import { mayUseOfflineTicket, networkUnavailable } from '../../apps/mobile/src/ticket-sync';

test('offline ticket bootstrap only trusts a definite outage and never falls back on revoked access', () => {
  assert.equal(networkUnavailable({isConnected:false,isInternetReachable:null}),true);
  assert.equal(networkUnavailable({isConnected:true,isInternetReachable:false}),true);
  assert.equal(networkUnavailable({isConnected:null,isInternetReachable:null}),false);
  assert.equal(networkUnavailable({isConnected:true,isInternetReachable:true}),false);
  for (const status of [401,403,404,410]) assert.equal(mayUseOfflineTicket(new ApiError(status,'test')),false);
  assert.equal(mayUseOfflineTicket(new TypeError('Network unavailable')),true);
});

test('Iraqi phone normalization supports local and Arabic digits', () => {
  for (const form of ['0770 123 4567','7701234567','9647701234567','+9647701234567','009647701234567','٠٧٧٠١٢٣٤٥٦٧','۰۷۷۰۱۲۳۴۵۶۷'])
    assert.equal(normalizeIraqiPhone(form), '+9647701234567');
  assert.equal(normalizeIraqiPhone('+12025550123'),null);
});
test('Baghdad calendar and locale format follow local day and direction', () => {
  assert.equal(baghdadDay(new Date('2026-12-02T21:01:00Z')),'2026-12-03');
  assert.equal(direction('ar'),'rtl');
  assert.equal(direction('en'),'ltr');
  assert.match(currency(12500,'en'),/12,500/);
});
test('contracts reject malformed booking, route, recurring schedule and GPS input', () => {
  assert.equal(holdSeat.safeParse({ tripId:'not-an-id', key:'x' }).success,false);
  assert.equal(routeInput.safeParse({ name:'Route',stops:[{stopId:crypto.randomUUID(),offset:10},{stopId:crypto.randomUUID(),offset:5}] }).success,false);
  assert.equal(recurringInput.safeParse({weekdays:[7]}).success,false);
  assert.equal(samples.safeParse({samples:[{id:crypto.randomUUID(),latitude:91,longitude:0,accuracy:10,recordedAt:new Date().toISOString()}]}).success,false);
});
test('password salts vary and verification rejects unknown credentials', async () => {
  const password='deliberately long test password';
  const first=await passwordHash(password);
  assert.notEqual(first,await passwordHash(password));
  assert.equal(await passwordMatches(password,first),true);
  assert.equal(await passwordMatches(password,undefined),false);
  assert.equal(await passwordMatches('different password',first),false);
});
test('TOTP matches the RFC 6238 SHA-1 test vector with six digits', () => {
  const key=Buffer.from('12345678901234567890');
  assert.equal(totpCounter(key,'287082',59000),1);
  assert.equal(totpCounter(key,'000000',59000),null);
});
test('gateway IP assertions are keyed, path-bound and short-lived', () => {
  const key = randomBytes(32).toString('hex');
  const original = process.env.DARB_GATEWAY_KEY;
  process.env.DARB_GATEWAY_KEY = key;
  try {
    const ip='203.0.113.10', path='/v1/auth/register';
    const signed = (time: string) => {
      const headers: Record<string,string> = {
        'x-darb-client-ip': ip, 'x-darb-assertion-time': time,
        'x-darb-assertion': createHmac('sha256', key).update(`${time}\nPOST\n${path}\n${ip}`).digest('hex'),
      };
      return { method:'POST', path, ip:'127.0.0.1', header: (name: string) => headers[name] } as Parameters<typeof clientIp>[0];
    };
    const current=signed(String(Date.now()));
    assert.equal(clientIp(current),ip);
    assert.equal(clientIp({...current,path:'/v1/auth/login'}),'127.0.0.1');
    assert.equal(clientIp(signed(String(Date.now()-40_000))),'127.0.0.1');
  } finally {
    if (original===undefined) delete process.env.DARB_GATEWAY_KEY;
    else process.env.DARB_GATEWAY_KEY=original;
  }
});
