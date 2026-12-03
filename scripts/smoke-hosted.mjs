import assert from 'node:assert/strict';

const origin = name => {
  const value = process.env[name];
  const parsed = URL.parse(value ?? '');
  if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== value) throw new Error(`Set ${name} to its canonical HTTPS origin`);
  return parsed;
};
const request = (base, path, options) => fetch(new URL(path,base), {
  ...options, redirect:'error', signal:AbortSignal.timeout(85_000),
});
const api = origin('DARB_API_ORIGIN');
const health = await request(api,'/v1/health');
assert.equal(health.status,200);
assert.deepEqual(await health.json(),{status:'ok'});
const description = await request(api,'/v1/openapi.json');
assert.equal(description.status,200);
assert.ok((await description.json()).paths?.['/v1/bookings/hold']);
const preflight = await request(api,'/v1/auth/login',{method:'OPTIONS',headers:{
  Origin:'https://unapproved.invalid','Access-Control-Request-Method':'POST',
}});
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),null);

for (const name of ['DARB_WEB_ORIGIN','DARB_OPERATOR_ORIGIN','DARB_ADMIN_ORIGIN']) {
  const app = origin(name);
  const release = await request(app,'/ar');
  assert.equal(release.status,200);
  assert.match(await release.text(),/<html[^>]+dir="rtl"/);
  const protectedRoute = await request(app,'/api/auth/me');
  assert.equal(protectedRoute.status,401,`${name} must reach the unified API`);
  assert.equal(protectedRoute.headers.get('cache-control'),'no-store');
  assert.equal(protectedRoute.headers.get('set-cookie'),null);
  const forged = await request(app,'/api/auth/logout',{method:'POST',headers:{Origin:'https://unapproved.invalid'}});
  assert.equal(forged.status,403);
  console.log(`${name}: HTTPS, RTL, backend routing and cross-origin refusal passed`);
}

const socketUrl = new URL('/v1/locations/live',api);
socketUrl.protocol = 'wss:';
await new Promise((resolve,reject) => {
  const socket = new WebSocket(socketUrl);
  let opened = false;
  const timeout = setTimeout(() => { socket.close();reject(new Error('WebSocket smoke timed out')); },50_000);
  socket.addEventListener('open',() => { opened = true; socket.send('{}'); },{once:true});
  socket.addEventListener('error',() => {
    if (!opened) { clearTimeout(timeout);reject(new Error('WSS handshake failed')); }
  },{once:true});
  socket.addEventListener('close',event => {
    clearTimeout(timeout);
    // A proxy can end an established connection without forwarding the backend's policy close frame.
    if (opened && (event.code===1008 || event.code===1006)) resolve();
    else reject(new Error(`Unexpected WSS close code ${event.code}`));
  },{once:true});
  socket.addEventListener('message',() => { socket.close();reject(new Error('WSS returned data without authorization')); },{once:true});
});
console.log('API health and OpenAPI, CORS denial and unauthenticated WSS refusal passed');
