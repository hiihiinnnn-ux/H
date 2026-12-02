import type { Sql } from '@darb/database';
import { one } from '@darb/database';
import { fail } from './common';

export type PaymentEvent = {
  id: string;
  reference: string;
  amountIqd: number;
  status: 'confirmed' | 'failed';
};

/** Implement with merchant-approved documentation and the provider's raw-body signature protocol. */
export interface ElectronicPaymentProvider {
  readonly name: string;
  createIntent(input: { paymentId: string; amountIqd: number; idempotencyKey: string }):
    Promise<{ reference: string; checkoutUrl: string }>;
  verifyEvent(rawBody: Uint8Array, headers: Headers): Promise<PaymentEvent>;
  refund(input: { reference: string; amountIqd: number; idempotencyKey: string }): Promise<{ reference: string }>;
  reconcile(reference: string): Promise<{ amountIqd: number; status: 'pending' | 'confirmed' | 'failed' | 'refunded' }>;
}

export async function recordBoardingReceivable(db: Sql, booking: string, amountIqd: number) {
  await db.query(`INSERT INTO payments (booking_id,provider,amount_iqd,status) VALUES ($1,'boarding',$2,'pending')`,
    [booking, amountIqd]);
}

export async function collectBoardingFare(db: Sql, booking: string, amountIqd: number, received: boolean) {
  if (amountIqd > 0 && !received) fail(409,'cash_not_received');
  const change = await db.query(`UPDATE payments SET status='confirmed'
    WHERE booking_id=$1 AND provider='boarding' AND status='pending' AND amount_iqd=$2`, [booking, amountIqd]);
  if (!change.rowCount) fail(409, 'payment_unavailable');
}

/** Call only after provider verification and inside a transaction. There is no public callback until a provider is approved. */
export async function reconcileElectronicEvent(db: Sql, provider: ElectronicPaymentProvider, raw: Uint8Array, headers: Headers) {
  const event = await provider.verifyEvent(raw, headers);
  const payment = await one<{ id: string; amount_iqd: number; status: string; booking_id: string | null }>(db,
    `SELECT id,amount_iqd,status,booking_id FROM payments WHERE provider=$1 AND provider_reference=$2 FOR UPDATE`, [provider.name,event.reference]);
  if (!payment || event.amountIqd !== payment.amount_iqd) fail(409,'payment_mismatch');
  const old = await one<{ payment_id: string; event_type: string }>(db,
    'SELECT payment_id,event_type FROM payment_events WHERE provider=$1 AND event_id=$2',[provider.name,event.id]);
  if (old) {
    if (old.payment_id !== payment.id || old.event_type !== event.status) fail(409,'payment_event_conflict');
    return { duplicate:true, status:payment.status };
  }
  if (payment.status !== 'pending' && payment.status !== event.status) fail(409,'payment_reconciliation_required');
  if (payment.booking_id && payment.status === 'pending') {
    const booking = await db.query(`UPDATE bookings SET status=$2 WHERE id=$1 AND status='payment_pending' AND expires_at>now()`,
      [payment.booking_id,event.status==='confirmed'?'confirmed':'cancelled']);
    if (!booking.rowCount) fail(409,'payment_reconciliation_required');
    if (event.status==='confirmed') {
      await db.query('INSERT INTO tickets (booking_id) VALUES ($1)',[payment.booking_id]);
      await db.query(`INSERT INTO notifications (account_id,kind,trip_id)
        SELECT account_id,'ticket_issued',trip_id FROM bookings WHERE id=$1`, [payment.booking_id]);
    }
  }
  await db.query('INSERT INTO payment_events (provider,event_id,payment_id,event_type) VALUES ($1,$2,$3,$4)',
    [provider.name,event.id,payment.id,event.status]);
  await db.query('UPDATE payments SET status=$2 WHERE id=$1', [payment.id,event.status]);
  return {duplicate:false,status:event.status};
}
