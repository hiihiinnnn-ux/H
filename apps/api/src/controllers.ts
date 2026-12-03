import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Database } from '@darb/database';
import { uuid } from '@darb/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Administration } from './admin';
import { Auth } from './auth';
import { TransportBooking } from './booking';
import { bearer, clientIp as ip, fail, limit, parse } from './common';
import { Groups } from './groups';
import { Operator } from './operator';
import { Documents } from './storage';
import { pushToken, Tracking } from './tracking';
import districtReference from './iraq-district-reference.json';

const id = (value: unknown) => parse(uuid, value);

@ApiTags('System')
@Controller()
export class HealthController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get('health') async health() {
    const result = await this.db.prisma.$queryRaw<{ ready: boolean }[]>`SELECT
      to_regclass('public.socket_grants') IS NOT NULL
      AND to_regclass('public.tickets') IS NOT NULL AS ready`.catch(() => []);
    if (!result[0]?.ready) fail(503, 'not_ready');
    return { status: 'ok' };
  }
  @Get('geography/governorates') async governorates() {
    return (await this.db.pool.query('SELECT id,name_ar,name_en,source_uri FROM governorates WHERE verified_at IS NOT NULL ORDER BY name_ar')).rows;
  }
  @Get('geography/district-reference') historicalDistricts() { return districtReference; }
}

@ApiTags('Accounts') @ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(@Inject(Auth) private readonly auth: Auth) {}
  @Post('register') register(@Body() body: unknown, @Req() r: Request) { return this.auth.register(body, ip(r)); }
  @Post('login') @HttpCode(200) login(@Body() body: unknown, @Req() r: Request) { return this.auth.login(body, ip(r)); }
  @Get('me') me(@Req() r: Request) { return this.auth.require(r); }
  @Patch('me') async profile(@Req() r: Request, @Body() body: unknown) { return this.auth.profile(await this.auth.require(r), body); }
  @Post('logout') async logout(@Req() r: Request) { return this.auth.revoke(await this.auth.require(r)); }
  @Get('sessions') async sessions(@Req() r: Request) { return this.auth.sessions(await this.auth.require(r)); }
  @Delete('sessions/:id') async revoke(@Req() r: Request, @Param('id') target: string) { return this.auth.revoke(await this.auth.require(r), id(target)); }
  @Post('email/send') async email(@Req() r: Request) { return this.auth.emailChallenge(await this.auth.require(r)); }
  @Post('email/verify') async verifyEmail(@Req() r: Request, @Body() body: unknown) { return this.auth.verifyEmail(await this.auth.require(r), body); }
  @Post('phone/send') async phone(@Req() r: Request, @Body() body: unknown) { return this.auth.phone(await this.auth.require(r), body, false); }
  @Post('phone/verify') async verifyPhone(@Req() r: Request, @Body() body: unknown) { return this.auth.phone(await this.auth.require(r), body, true); }
  @Post('recover') recover(@Req() r: Request, @Body() body: unknown) { return this.auth.recovery(body, ip(r)); }
  @Post('reset') reset(@Req() r: Request, @Body() body: unknown) { return this.auth.reset(body, ip(r)); }
  @Post('mfa/enroll') async enroll(@Req() r: Request, @Body() body: unknown) { return this.auth.enroll(await this.auth.require(r), body); }
  @Post('mfa/activate') async activate(@Req() r: Request, @Body() body: unknown) { return this.auth.activate(await this.auth.require(r), body); }
}

@ApiTags('Trips and bookings')
@Controller()
export class BookingController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(TransportBooking) private readonly booking: TransportBooking,
    @Inject(Database) private readonly db: Database) {}
  @Get('stops') async stops(@Req() r: Request) {
    await limit(this.db.pool, `stops:${ip(r)}`, 240, 60);
    return this.booking.stops(await this.auth.actor(bearer(r), false));
  }
  @Get('trips') async trips(@Req() r: Request, @Query() query: unknown) {
    await limit(this.db.pool, `search:${ip(r)}`, 240, 60); return this.booking.discover(query, await this.auth.actor(bearer(r), false));
  }
  @Get('trips/academic-babil') @ApiBearerAuth() async pilot(@Req() r: Request) {
    await limit(this.db.pool, `pilot:${ip(r)}`, 120, 60);
    return { pilot: await this.booking.pilot(await this.auth.require(r, true)) };
  }
  @Get('trips/:id/seats') async seats(@Req() r: Request, @Param('id') trip: string, @Query() query: unknown) {
    await limit(this.db.pool, `seats:${ip(r)}`, 240, 60);
    return this.booking.seats(id(trip), query, await this.auth.actor(bearer(r), false));
  }
  @Get('bookings') @ApiBearerAuth() async list(@Req() r: Request) { return this.booking.list(await this.auth.require(r)); }
  @Post('bookings/hold') @ApiBearerAuth() async hold(@Req() r: Request, @Body() body: unknown) { return this.booking.hold(await this.auth.require(r, true), body); }
  @Post('bookings/:id/confirm') @ApiBearerAuth() async confirm(@Req() r: Request, @Param('id') key: string) { return this.booking.confirm(await this.auth.require(r, true), id(key)); }
  @Post('bookings/:id/cancel') @ApiBearerAuth() async cancel(@Req() r: Request, @Param('id') key: string) { return this.booking.cancel(await this.auth.require(r, true), id(key)); }
  @Get('bookings/:id/ticket') @ApiBearerAuth() async ticket(@Req() r: Request, @Param('id') key: string) { return this.booking.ticket(await this.auth.require(r), id(key)); }
  @Post('bookings/:id/complaints') @ApiBearerAuth() async complaint(@Req() r: Request, @Param('id') key: string, @Body() body: unknown) { return this.booking.feedback(await this.auth.require(r, true), id(key), body, false); }
  @Post('bookings/:id/rating') @ApiBearerAuth() async rating(@Req() r: Request, @Param('id') key: string, @Body() body: unknown) { return this.booking.feedback(await this.auth.require(r, true), id(key), body, true); }
}

@ApiTags('Operator') @ApiBearerAuth()
@Controller('operator')
export class OperatorController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(Operator) private readonly operator: Operator,
    @Inject(Groups) private readonly groups: Groups, @Inject(Documents) private readonly documents: Documents) {}
  @Get('organizations') async list(@Req() r: Request) { return this.operator.organizations(await this.auth.require(r)); }
  @Post('organizations') async create(@Req() r: Request, @Body() body: unknown) { return this.operator.create(await this.auth.require(r, true), body); }
  @Get('organizations/:org') async dashboard(@Req() r: Request, @Param('org') org: string) { return this.operator.dashboard(await this.auth.require(r, true), id(org)); }
  @Post('organizations/:org/documents') async upload(@Req() r: Request, @Param('org') org: string, @Body() body: unknown) { return this.documents.upload(await this.auth.require(r, true), id(org), body); }
  @Get('organizations/:org/documents/:id') async download(@Req() r: Request, @Param('org') org: string, @Param('id') key: string) { return this.documents.download(await this.auth.require(r, true), id(key), id(org)); }
  @Post('organizations/:org/:resource') async edit(@Req() r: Request, @Param('org') org: string, @Param('resource') resource: string, @Body() body: unknown) {
    return this.operator.edit(await this.auth.require(r, true), id(org), resource, body);
  }
  @Post('organizations/:org/trips/:id/publish') async publish(@Req() r: Request, @Param('org') org: string, @Param('id') trip: string) {
    return this.operator.publish(await this.auth.require(r, true), id(org), id(trip));
  }
  @Get('organizations/:org/groups/:id') async roster(@Req() r: Request, @Param('org') org: string, @Param('id') group: string) {
    return this.groups.roster(await this.auth.require(r, true), id(org), id(group));
  }
  @Post('organizations/:org/groups/:id') async manage(@Req() r: Request, @Param('org') org: string, @Param('id') group: string, @Body() body: unknown) {
    return this.groups.manage(await this.auth.require(r, true), id(org), id(group), body);
  }
  @Post('organizations/:org/messages/:id/hide') async hide(@Req() r: Request, @Param('org') org: string, @Param('id') message: string, @Body() body: unknown) {
    return this.groups.moderate(await this.auth.require(r, true), id(message), body, id(org));
  }
  @Post('organizations/:org/complaints/:id') async complaint(@Req() r: Request, @Param('org') org: string, @Param('id') complaint: string, @Body() body: unknown) {
    return this.operator.complaint(await this.auth.require(r, true), id(org), id(complaint), body);
  }
  @Get('invitations') async invitations(@Req() r: Request) { return this.operator.invitations(await this.auth.require(r, true)); }
  @Post('invitations/:id/accept') async accept(@Req() r: Request, @Param('id') invitation: string) { return this.operator.accept(await this.auth.require(r, true), id(invitation)); }
}

@ApiTags('Groups') @ApiBearerAuth()
@Controller('groups')
export class GroupsController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(Groups) private readonly groups: Groups) {}
  @Get() async list(@Req() r: Request) { return this.groups.list(await this.auth.actor(bearer(r), false)); }
  @Get(':id') async detail(@Req() r: Request, @Param('id') group: string) { return this.groups.detail(await this.auth.require(r, true), id(group)); }
  @Post(':id/join') async join(@Req() r: Request, @Param('id') group: string) { return this.groups.join(await this.auth.require(r, true), id(group)); }
  @Post(':id/messages') async message(@Req() r: Request, @Param('id') group: string, @Body() body: unknown) { return this.groups.message(await this.auth.require(r, true), id(group), body); }
  @Post('messages/:id/report') async moderate(@Req() r: Request, @Param('id') message: string, @Body() body: unknown) { return this.groups.moderate(await this.auth.require(r, true), id(message), body); }
  @Post('trips/:id/absent') async absence(@Req() r: Request, @Param('id') trip: string) { return this.groups.absence(await this.auth.require(r, true), id(trip)); }
}

@ApiTags('Driver and tracking') @ApiBearerAuth()
@Controller()
export class TrackingController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(Tracking) private readonly tracking: Tracking,
    @Inject(TransportBooking) private readonly booking: TransportBooking) {}
  @Get('driver/trips') async trips(@Req() r: Request) { return this.tracking.driverTrips(await this.auth.require(r, true)); }
  @Get('driver/trips/:id') async detail(@Req() r: Request, @Param('id') trip: string) { return this.tracking.driverDetail(await this.auth.require(r, true), id(trip)); }
  @Post('driver/trips/:id/start') async start(@Req() r: Request, @Param('id') trip: string) { return this.tracking.transition(await this.auth.require(r, true), id(trip), 'start'); }
  @Post('driver/trips/:id/end') async end(@Req() r: Request, @Param('id') trip: string) { return this.tracking.transition(await this.auth.require(r, true), id(trip), 'end'); }
  @Post('driver/trips/:id/location') async ingest(@Req() r: Request, @Param('id') trip: string, @Body() body: unknown) {
    return this.tracking.ingest(await this.auth.require(r, true), id(trip), body);
  }
  @Post('driver/trips/:id/scan') async scan(@Req() r: Request, @Param('id') trip: string, @Body() body: unknown) {
    return this.booking.board(await this.auth.require(r, true), id(trip), body);
  }
  @Post('driver/trips/:id/attendance/:passenger') async board(@Req() r: Request, @Param('id') trip: string, @Param('passenger') passenger: string) {
    return this.tracking.groupBoard(await this.auth.require(r, true), id(trip), id(passenger));
  }
  @Post('driver/trips/:id/incidents') async incident(@Req() r: Request, @Param('id') trip: string, @Body() body: unknown) {
    return this.tracking.incident(await this.auth.require(r, true), id(trip), body);
  }
  @Get('trips/:id/location') async location(@Req() r: Request, @Param('id') trip: string) { return this.tracking.location(await this.auth.require(r, true), id(trip)); }
  @Post('trips/:id/live') async grant(@Req() r: Request, @Param('id') trip: string) { return this.tracking.grant(await this.auth.require(r, true), id(trip)); }
}

@ApiTags('Notifications') @ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(Database) private readonly db: Database) {}
  @Get() async list(@Req() r: Request) {
    const actor = await this.auth.require(r);
    return (await this.db.pool.query(`SELECT id,kind,trip_id,created_at,read_at FROM notifications
      WHERE account_id=$1 ORDER BY created_at DESC LIMIT 100`, [actor.id])).rows;
  }
  @Patch(':id') async read(@Req() r: Request, @Param('id') key: string) {
    const actor = await this.auth.require(r);
    await this.db.pool.query('UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND account_id=$2', [id(key), actor.id]);
    return { ok: true };
  }
  @Post('devices') async push(@Req() r: Request, @Body() body: unknown) {
    const actor = await this.auth.require(r, true);
    const { token } = parse(z.object({ token: pushToken }), body);
    await limit(this.db.pool, `push:${actor.id}`, 8, 3600);
    await this.db.pool.query(`INSERT INTO push_devices VALUES ($1,$2) ON CONFLICT (token) DO UPDATE SET session_id=excluded.session_id`, [token, actor.sessionId]);
    return { ok: true };
  }
}

@ApiTags('Administration') @ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(@Inject(Auth) private readonly auth: Auth, @Inject(Administration) private readonly admin: Administration,
    @Inject(Documents) private readonly documents: Documents) {}
  @Post('review') async review(@Req() r: Request, @Body() body: unknown) {
    return this.admin.review(await this.auth.privileged(r, 'admin','super_admin','verification','support','regulatory'), body);
  }
  @Post('verify/:type/:id') async verify(@Req() r: Request, @Param('type') type: string, @Param('id') key: string, @Body() body: unknown) {
    return this.admin.verify(await this.auth.privileged(r, 'admin','super_admin','verification'), type, id(key), body);
  }
  @Get('documents/:id') async download(@Req() r: Request, @Param('id') key: string) {
    return this.documents.download(await this.auth.privileged(r, 'admin','super_admin','verification'), id(key));
  }
  @Post('accounts/:id/status') async status(@Req() r: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.admin.account(await this.auth.privileged(r, 'admin','super_admin'), id(key), body);
  }
  @Post('accounts/:id/roles') async roles(@Req() r: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.admin.role(await this.auth.privileged(r, 'super_admin'), id(key), body);
  }
  @Post('complaints/:id/resolve') async complaint(@Req() r: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.admin.complaint(await this.auth.privileged(r, 'admin','super_admin','support'), id(key), body);
  }
}
