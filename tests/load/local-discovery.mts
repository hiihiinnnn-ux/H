import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Database, one } from '../../packages/database/src';

const database = process.env.TEST_DATABASE_URL;
if (!database || !new URL(database).pathname.endsWith('_test')) throw new Error('Set a disposable TEST_DATABASE_URL');
const db = new Database(database);
const fixture = await one<{ origin:string; destination:string; service_date:string }>(db.pool,`
  SELECT a.stop_id AS origin,b.stop_id AS destination,(t.departure_at AT TIME ZONE 'Asia/Baghdad')::date::text AS service_date
  FROM trips t JOIN route_stops a ON a.route_id=t.route_id AND a.position=0
  JOIN route_stops b ON b.route_id=t.route_id AND b.position=1 JOIN organizations o ON o.id=t.organization_id
  WHERE t.status='published' AND t.departure_at>now() AND o.name LIKE 'Browser operator %'
  ORDER BY t.departure_at DESC LIMIT 1`);
await db.close();
if (!fixture) throw new Error('Run Playwright first to create an isolated published trip');

const host = '127.0.0.1';
const port=4400;
const base=`http://${host}:${port}`;
const metricsToken=randomBytes(32).toString('hex');
const api=spawn(process.execPath,['dist/main.mjs'],{
  cwd:resolve('apps/api'),stdio:['ignore','ignore','inherit'],env:{
    ...process.env,NODE_ENV:'production',HOST:host,PORT:String(port),DATABASE_URL:database,
    MFA_ENCRYPTION_KEY:randomBytes(32).toString('base64'),METRICS_TOKEN:metricsToken,
  },
});
try {
  let ready=false;
  for(let attempt=0;attempt<40;attempt++){
    if(api.exitCode!==null) throw new Error('The production-mode API exited before health became ready');
    ready=await fetch(base+'/v1/health').then(response=>response.ok,()=>false);
    if(ready)break;
    await delay(250);
  }
  assert.ok(ready,'API did not become ready');
  const denied=await fetch(base+'/v1/metrics');
  assert.equal(denied.status,404);
  const metrics=await fetch(base+'/v1/metrics',{headers:{Authorization:'Bearer '+metricsToken}});
  assert.match(await metrics.text(),/darb_http_requests_total\{status="200"\}/);
  console.log('Production-mode API health and protected metrics passed.');
  const load=spawn(process.env.K6_EXECUTABLE ?? 'k6',['run','--quiet','tests/load/discovery.js'],{
    stdio:'inherit',env:{...process.env,DARB_LOAD_URL:base,DARB_LOAD_FROM:fixture.origin,
      DARB_LOAD_TO:fixture.destination,DARB_LOAD_DATE:fixture.service_date},
  });
  const exitCode=await new Promise<number>((resolve,reject)=>{
    load.once('error',reject);load.once('exit',code=>resolve(code??1));
  });
  process.exitCode=exitCode;
} finally { api.kill(); }
