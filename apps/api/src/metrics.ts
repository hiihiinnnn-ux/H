import { timingSafeEqual } from 'node:crypto';
import type { Application } from 'express';
import { sha256 } from './common';

export function installMetrics(app: Application) {
  const token = process.env.METRICS_TOKEN;
  if (!token) return;
  const expected = Buffer.from(sha256('Bearer ' + token));
  const buckets = [0.01,0.05,0.1,0.25,0.5,1,2,5];
  const totals = Array<number>(buckets.length).fill(0);
  const counts = new Map<number,number>();
  let count = 0;
  let seconds = 0;
  app.get('/v1/metrics', (request,response) => {
    const provided = Buffer.from(sha256(request.header('authorization') ?? ''));
    if (!timingSafeEqual(expected,provided)) { response.status(404).json({ code:'not_found' });return; }
    const lines = [
      '# TYPE darb_http_requests_total counter',
      ...[...counts].map(([status,total])=>`darb_http_requests_total{status="${status}"} ${total}`),
      '# TYPE darb_http_request_duration_seconds histogram',
      ...buckets.map((bound,index)=>`darb_http_request_duration_seconds_bucket{le="${bound}"} ${totals[index]}`),
      `darb_http_request_duration_seconds_bucket{le="+Inf"} ${count}`,
      `darb_http_request_duration_seconds_count ${count}`,
      `darb_http_request_duration_seconds_sum ${seconds}`,
    ];
    response.type('text/plain; version=0.0.4').send(lines.join('\n')+'\n');
  });
  app.use((_request,response,next) => {
    const start = performance.now();
    response.on('finish', () => {
      const duration = (performance.now()-start)/1000;
      count++;
      seconds += duration;
      for (const [index,bound] of buckets.entries()) {
        if (duration<=bound) totals[index]=(totals[index]??0)+1;
      }
      counts.set(response.statusCode,(counts.get(response.statusCode)??0)+1);
    });
    next();
  });
}
