import { fail } from './common';

export async function emailCode(email: string, token: string, recovery: boolean) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM) fail(503, 'email_unavailable');
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: EMAIL_FROM, to: [email],
      subject: recovery ? 'درب | استرجاع الحساب' : 'درب | تفعيل البريد الإلكتروني',
      text: `انسخ هذا الرمز إلى نموذج درب. تنتهي صلاحيته بعد 30 دقيقة.\n\n${token}\n\nCopy this code into DARB. It expires in 30 minutes.` }),
  }).catch(() => null);
  if (!result?.ok) fail(503, 'email_unavailable');
}

export async function verifySms(phone: string, code?: string) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) fail(503, 'sms_unavailable');
  const endpoint = code ? 'VerificationCheck' : 'Verifications';
  const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(TWILIO_VERIFY_SERVICE_SID)}/${endpoint}`, {
    method: 'POST', signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64')}` },
    body: new URLSearchParams(code ? { To: phone, Code: code } : { To: phone, Channel: 'sms' }),
  }).catch(() => null);
  if (!response || response.status >= 500) fail(503, 'sms_unavailable');
  if (!response.ok) fail(400, 'sms_failed');
  if (code && (await response.json()).status !== 'approved') fail(400, 'invalid_code');
}
