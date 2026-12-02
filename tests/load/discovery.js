import { check, sleep } from 'k6';
import http from 'k6/http';

const { DARB_LOAD_URL, DARB_LOAD_FROM, DARB_LOAD_TO, DARB_LOAD_DATE } = __ENV;
if (!DARB_LOAD_URL || !DARB_LOAD_FROM || !DARB_LOAD_TO || !DARB_LOAD_DATE) {
  throw new Error('Set DARB_LOAD_URL and fixture stop IDs and date for an isolated environment');
}
export const options = {
  vus: 10, duration: '20s',
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<800'] },
};

export default function discovery() {
  const url = DARB_LOAD_URL.replace(/\/$/, '');
  const response = http.get(`${url}/v1/trips?from=${DARB_LOAD_FROM}&to=${DARB_LOAD_TO}&date=${DARB_LOAD_DATE}`);
  check(response, { 'trip catalog returned 200': result => result.status === 200 });
  sleep(1);
}
