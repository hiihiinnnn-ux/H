import { z } from 'zod';
import { normalizeIraqiPhone } from './locale';

export const uuid = z.uuid();
export const idempotencyKey = z.string().regex(/^[a-zA-Z0-9_-]{16,100}$/);
export const title = z.string().trim().min(2).max(120);
export const note = z.string().trim().min(3).max(2000);
export const email = z.email().max(254).transform(value => value.toLowerCase());
export const newPassword = z.string().min(12).max(128);
export const phone = z.string().max(36).transform((value, context) => {
  const normalized = normalizeIraqiPhone(value);
  if (normalized) return normalized;
  context.addIssue({ code: 'custom', message: 'Invalid Iraqi mobile number' });
  return z.NEVER;
});
export const code = z.string().regex(/^\d{6}$/);
export const day = z.iso.date();
export const timestamp = z.iso.datetime({ offset: true });
export const money = z.number().int().min(0).max(100_000_000);
export const organizationRoles = ['bus_owner', 'company_owner', 'manager', 'driver'] as const;
export const platformRoles = ['support', 'verification', 'regulatory', 'admin', 'super_admin'] as const;
export type PlatformRole = typeof platformRoles[number];
export const bookingStatuses = ['held', 'expired', 'cancelled', 'payment_pending', 'confirmed', 'boarded', 'completed'] as const;
export type BookingStatus = typeof bookingStatuses[number];

export const signUp = z.object({ email, displayName: title, password: newPassword, device: title });
export const signIn = z.object({ email, password: z.string().min(1).max(128), device: title, code: code.optional() });
export const searchTrips = z.object({ from: uuid, to: uuid, date: day, sort: z.enum(['departure', 'fare']).default('departure') });
export const segment = z.object({ from: uuid, to: uuid });
export const holdSeat = segment.extend({ tripId: uuid, seat: z.string().min(1).max(12), key: idempotencyKey });
export const stopInput = z.object({
  governorateId: z.string().regex(/^(?:IQG\d{2}|darb-halabja)$/).optional(),
  nameAr: title, nameEn: title, kind: z.enum(['stop', 'terminal']).default('stop'),
  latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
}).refine(value => (value.latitude === undefined) === (value.longitude === undefined));
export const vehicleInput = z.object({
  label: title, plate: title, seats: z.array(z.object({
    label: z.string().trim().min(1).max(12),
    row: z.number().int().min(1).max(50), column: z.number().int().min(1).max(8),
  })).min(1).max(150),
});
export const routeInput = z.object({ name: title, stops: z.array(z.object({
  stopId: uuid, offset: z.number().int().min(0).max(2880),
})).min(2).max(50) }).refine(value => value.stops[0]?.offset === 0 &&
  value.stops.every((stop, index) => index === 0 || stop.offset > value.stops[index - 1]!.offset));
export const tripInput = z.object({
  routeId: uuid, vehicleId: uuid, driverId: uuid, groupId: uuid.optional(), departureAt: timestamp,
  fareIqd: money, payOnBoard: z.boolean(), cancelBeforeMinutes: z.number().int().min(0).max(10080).default(60),
});
export const recurringInput = tripInput.omit({ departureAt: true, cancelBeforeMinutes: true }).extend({
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  departureLocal: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/), startsOn: day, endsOn: day,
}).refine(value => value.startsOn <= value.endsOn);
export const groupInput = z.object({
  routeId: uuid, name: title, kind: z.enum(['university', 'employee', 'private', 'public']),
  visibility: z.enum(['public', 'approval', 'invite']), capacity: z.number().int().min(1).max(1000),
  periodDays: z.number().int().min(1).max(366), fareIqd: money,
});
export const samples = z.object({ samples: z.array(z.object({
  id: uuid, latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(10_000), recordedAt: timestamp,
})).min(1).max(50) });

export type Actor = {
  id: string; sessionId: string; email: string; displayName: string; phone: string | null;
  emailVerified: boolean; phoneVerified: boolean; mfa: boolean; roles: PlatformRole[];
};
export type Credentials = { token: string; actor: Actor; expiresAt: string };
export type Place = { id: string; name_ar: string; name_en: string; governorate_ar?: string | null; governorate_en?: string | null };
export type BabilPilot = { id: string; day: string; departure_at: string; fare_iqd: number; origin: Place; destination: Place };
export type Trip = {
  id: string; operator: string; vehicle: string; route: string; departure_at: string; arrival_at: string;
  fare_iqd: number; pay_on_board: boolean; available: number;
};
export type Seat = { label: string; row_number: number; column_number: number; available: boolean };
export type Booking = {
  id: string; trip_id: string; status: BookingStatus; seat_label: string; fare_iqd: number; expires_at: string;
  departure_at: string; operator: string; board_ar: string; board_en: string; drop_ar: string; drop_en: string;
  ticket_id: string | null;
};
export type Ticket = Booking & { passenger: string; qr: string };
export type Group = {
  id: string; name: string; operator: string; kind: string; visibility: string; capacity: number;
  period_days: number; fare_iqd: number; membership: string | null;
};
export type Location = {
  status: 'live' | 'stale' | 'offline'; sample: {
    latitude: number; longitude: number; accuracy_m: number; recorded_at: string;
  } | null;
};
