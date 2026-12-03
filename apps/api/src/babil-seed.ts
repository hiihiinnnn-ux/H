import { Database, one } from '@darb/database';
import { babil } from './babil';
import { passwordHash } from './crypto';

export async function seedBabil(db: Database, passwords: { owner: string; driver: string; passenger: string }) {
  const accounts = [
    { id: babil.owner, email: 'owner.babil@academic.darb.invalid', name: 'مالك الباص التجريبي', password: passwords.owner },
    { id: babil.driver, email: 'driver.babil@academic.darb.invalid', name: 'سائق بابل التجريبي', password: passwords.driver },
    { id: babil.passenger, email: 'passenger.babil@academic.darb.invalid', name: 'راكب بابل التجريبي', password: passwords.passenger },
  ];
  const values = accounts.map(account => account.password);
  if (values.some(password => typeof password !== 'string' || password.length < 24 || password.length > 128) || new Set(values).size !== values.length) {
    throw new Error('Provide three distinct synthetic account passwords of 24 to 128 characters');
  }
  const hashes = await Promise.all(values.map(passwordHash));
  return db.transaction(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('darb_academic_babil'))");
    if (!await one(tx, 'SELECT 1 FROM governorates WHERE id=$1 AND verified_at IS NOT NULL', [babil.governorate])) {
      throw new Error('The verified DARB Babil governorate reference is missing');
    }
    for (const [index, account] of accounts.entries()) {
      await tx.query(`INSERT INTO accounts (id,email,display_name,password_hash,email_verified_at)
        VALUES ($1,$2,$3,$4,now()) ON CONFLICT (id) DO NOTHING`, [account.id, account.email, account.name, hashes[index]]);
      if (!await one(tx, `SELECT 1 FROM accounts a WHERE id=$1 AND email=$2 AND suspended_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM platform_grants WHERE account_id=a.id)`, [account.id, account.email])) {
        throw new Error('An academic account requires owner review');
      }
    }
    await tx.query(`INSERT INTO organizations (id,owner_id,name,kind,status)
      VALUES ($1,$2,'مشغّل بابل الأكاديمي · Babil Academic Operator','individual','verified') ON CONFLICT (id) DO NOTHING`, [babil.organization,babil.owner]);
    if (!await one(tx, "SELECT 1 FROM organizations WHERE id=$1 AND owner_id=$2 AND status='verified'", [babil.organization,babil.owner])) {
      throw new Error('The dedicated Babil organization requires owner review');
    }
    await tx.query(`INSERT INTO organization_members VALUES ($1,$2,'bus_owner'),($1,$3,'driver') ON CONFLICT DO NOTHING`,
      [babil.organization,babil.owner,babil.driver]);
    await tx.query(`INSERT INTO drivers VALUES ($1,$2,'verified') ON CONFLICT DO NOTHING`, [babil.organization,babil.driver]);
    await tx.query(`INSERT INTO vehicles (id,organization_id,label,plate,verification_status)
      VALUES ($1,$2,'باص بابل الأكاديمي · Babil Academic Bus','ACADEMIC-BABIL','verified') ON CONFLICT (id) DO NOTHING`, [babil.vehicle,babil.organization]);
    await tx.query(`INSERT INTO seats (vehicle_id,label,row_number,column_number)
      SELECT $1, row_number::text || chr(64+column_number),row_number,column_number
      FROM generate_series(1,6) row_number CROSS JOIN generate_series(1,4) column_number ON CONFLICT DO NOTHING`, [babil.vehicle]);
    await tx.query(`INSERT INTO stops (id,organization_id,governorate_id,name_ar,name_en)
      VALUES ($1,$3,$4,'الحلّة (نقطة اختبار)','Hillah (academic boarding point)'),
      ($2,$3,$4,'جامعة بابل (نقطة اختبار)','University of Babylon (academic drop-off)') ON CONFLICT (id) DO NOTHING`,
      [babil.hillah,babil.university,babil.organization,babil.governorate]);
    const stops = await tx.query(`SELECT id FROM stops WHERE id=ANY($1::uuid[]) AND organization_id=$2
      AND governorate_id=$3 AND latitude IS NULL AND longitude IS NULL`, [[babil.hillah,babil.university],babil.organization,babil.governorate]);
    if (stops.rowCount !== 2) throw new Error('Academic stop references or coordinates require owner review');
    await tx.query(`INSERT INTO routes (id,organization_id,name) VALUES ($1,$2,'الحلّة ← جامعة بابل · Hillah to University of Babylon') ON CONFLICT (id) DO NOTHING`,
      [babil.route,babil.organization]);
    await tx.query(`INSERT INTO route_stops VALUES ($1,$2,0,$3,0),($1,$2,1,$4,30) ON CONFLICT DO NOTHING`,
      [babil.route,babil.organization,babil.hillah,babil.university]);
    await tx.query(`INSERT INTO transport_groups (id,organization_id,route_id,name,kind,visibility,capacity,period_days,fare_iqd)
      VALUES ($1,$2,$3,'خط جامعة بابل · University of Babylon Transport Line (Academic)','university','invite',24,30,2000)
      ON CONFLICT (id) DO NOTHING`, [babil.group,babil.organization,babil.route]);
    if (!await one(tx, "SELECT 1 FROM transport_groups WHERE id=$1 AND organization_id=$2 AND route_id=$3 AND visibility='invite'",
      [babil.group,babil.organization,babil.route])) throw new Error('The Babil group must retain invitation-only access');
    await tx.query(`INSERT INTO group_memberships (group_id,account_id,status) VALUES ($1,$2,'invited') ON CONFLICT DO NOTHING`,
      [babil.group,babil.passenger]);
    const schedule = await one<{ day: string }>(tx, `SELECT COALESCE(
      (SELECT min((departure_at AT TIME ZONE 'Asia/Baghdad')::date) FROM trips
        WHERE recurring_schedule_id=$1 AND status='published' AND departure_at>now()),
      GREATEST((now() AT TIME ZONE 'Asia/Baghdad')::date,
        (SELECT max((departure_at AT TIME ZONE 'Asia/Baghdad')::date) FROM trips WHERE recurring_schedule_id=$1))+1
      )::text AS day`, [babil.bookingSchedule]);
    if (!schedule) throw new Error('Could not calculate the next Baghdad departure');
    await tx.query(`INSERT INTO recurring_schedules
      (id,organization_id,route_id,vehicle_id,driver_id,group_id,weekdays,departure_local,starts_on,ends_on,fare_iqd,pay_on_board)
      VALUES ($1,$3,$4,$5,$6,NULL,ARRAY[0,1,2,3,4,5,6]::smallint[],'07:30',$8,$8,2000,true),
      ($2,$3,$4,$5,$6,$7,ARRAY[0,1,2,3,4,5,6]::smallint[],'14:30',$8::date+1,$8::date+14,0,false)
      ON CONFLICT (id) DO UPDATE SET ends_on=GREATEST(recurring_schedules.ends_on,excluded.ends_on),
        starts_on=CASE WHEN recurring_schedules.group_id IS NULL THEN excluded.starts_on ELSE recurring_schedules.starts_on END`,
      [babil.bookingSchedule,babil.groupSchedule,babil.organization,babil.route,babil.vehicle,babil.driver,babil.group,schedule.day]);
    await tx.query(`INSERT INTO trips (organization_id,route_id,vehicle_id,driver_id,group_id,recurring_schedule_id,departure_at,fare_iqd,pay_on_board,status)
      SELECT organization_id,route_id,vehicle_id,driver_id,group_id,id,
        ($3::date + CASE WHEN group_id IS NULL THEN 0 ELSE 1 END + departure_local) AT TIME ZONE 'Asia/Baghdad',fare_iqd,pay_on_board,'published'
      FROM recurring_schedules WHERE id IN ($1,$2) ON CONFLICT (recurring_schedule_id,departure_at) DO NOTHING`,
      [babil.bookingSchedule,babil.groupSchedule,schedule.day]);
    return schedule.day;
  });
}
