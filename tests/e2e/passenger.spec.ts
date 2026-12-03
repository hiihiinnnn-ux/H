import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Database, one } from '../../packages/database/src';
import { baghdadDay } from '../../packages/shared/src/locale';
import { seedBabil } from '../../apps/api/src/babil-seed';

const testUrl=process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) throw new Error('Use a disposable test database');
const db=new Database(testUrl);
test.afterAll(async()=>db.close());

test('English passenger registers, searches, holds, confirms and opens a QR ticket',async({page,context})=>{
  const suffix=randomUUID().slice(0,8);const email=`browser.${suffix}@fixture.invalid`;
  await page.goto('/en/profile');
  await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await page.getByLabel('Name',{exact:true}).fill('Browser Fixture');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('Long disposable fixture password');
  await page.locator('form').getByRole('button',{name:'Create account'}).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.locator('.account-menu summary').click();
  await expect(page.locator('.account-menu').getByRole('link',{name:'My tickets'})).toBeVisible();
  await expect(page.locator('.account-menu').getByRole('link',{name:'My groups'})).toHaveAttribute('href','/en/groups/mine');
  await page.keyboard.press('Escape');
  const cookie=(await context.cookies()).find(value=>value.name==='darb-local-session');
  expect(cookie?.httpOnly).toBe(true);
  const future=new Date(Date.now()+36*3_600_000);
  const sorted=await db.transaction(async tx=>{
    const user=(await one<{id:string}>(tx,'UPDATE accounts SET email_verified_at=now() WHERE email=$1 RETURNING id',[email]))!;
    const org=(await one<{id:string}>(tx,`INSERT INTO organizations (owner_id,name,kind,status)
      VALUES ($1,$2,'company','verified') RETURNING id`,[user.id,`Browser operator ${suffix}`]))!;
    const out=(await one<{id:string}>(tx,`INSERT INTO stops (organization_id,name_ar,name_en)
      VALUES ($1,'محطة الانطلاق',$2) RETURNING id`,[org.id,`Browser outbound ${suffix}`]))!;
    const end=(await one<{id:string}>(tx,`INSERT INTO stops (organization_id,name_ar,name_en)
      VALUES ($1,'محطة الوصول',$2) RETURNING id`,[org.id,`Browser destination ${suffix}`]))!;
    const vehicle=(await one<{id:string}>(tx,`INSERT INTO vehicles (organization_id,label,plate,verification_status)
      VALUES ($1,'Browser bus',$2,'verified') RETURNING id`,[org.id,suffix]))!;
    await tx.query(`INSERT INTO seats VALUES ($1,'A1',1,1),($1,'A2',1,2)`,[vehicle.id]);
    await tx.query(`INSERT INTO drivers VALUES ($1,$2,'verified')`,[org.id,user.id]);
    const route=(await one<{id:string}>(tx,`INSERT INTO routes (organization_id,name) VALUES ($1,'Browser route') RETURNING id`,[org.id]))!;
    await tx.query('INSERT INTO route_stops VALUES ($1,$2,0,$3,0),($1,$2,1,$4,40)',[route.id,org.id,out.id,end.id]);
    await tx.query(`INSERT INTO trips (organization_id,route_id,vehicle_id,driver_id,departure_at,fare_iqd,pay_on_board,status)
      VALUES ($1,$2,$3,$4,$5,14000,true,'published')`,[org.id,route.id,vehicle.id,user.id,future]);
    return {out:out.id,end:end.id};
  });
  await page.getByRole('link',{name:'Home',exact:true}).click();
  await page.getByLabel('Boarding stop').selectOption(sorted.out);
  await page.getByLabel('Drop-off stop').selectOption(sorted.end);
  await page.getByRole('button',{name:'Swap stops'}).click();
  await expect(page.getByLabel('Boarding stop')).toHaveValue(sorted.end);
  await page.getByRole('button',{name:'Swap stops'}).click();
  await page.getByLabel('Travel date').fill(baghdadDay(future));
  await page.getByRole('button',{name:'Find a bus'}).click();
  await expect(page.getByText(`Browser operator ${suffix}`)).toBeVisible();
  await page.getByRole('button',{name:'Choose your seat'}).click();
  await page.getByRole('button',{name:'Seat A1'}).click();
  await page.getByRole('button',{name:'Hold seat'}).click();
  await page.getByRole('button',{name:'Confirm booking'}).click();
  await expect(page.getByText('Your ticket is ready')).toBeVisible();
  await page.getByRole('article',{name:'Choose your seat'}).getByRole('link',{name:'Tickets'}).click();
  await page.getByRole('button',{name:'Tickets',exact:true}).click();
  await expect(page.getByRole('img',{name:'Ticket QR code'})).toBeVisible();
  const badOrigin=await page.request.post('/api/auth/logout',{headers:{Origin:'https://unrelated.invalid'}});
  expect(badOrigin.status()).toBe(403);
  await page.locator('.account-menu summary').click();
  await page.locator('.account-menu').getByRole('button',{name:'Sign out'}).click();
  await expect(page.locator('.account-menu summary')).toContainText('Sign in');
});

test('Arabic desktop and narrow viewport retain RTL and language navigation',async({page})=>{
  for(const width of [360,390,430,768,1024,1440,1920]){
    await page.setViewportSize({width,height:844});
    await page.goto('/ar');
    await expect(page.locator('html')).toHaveAttribute('dir','rtl');
    await expect(page.getByRole('heading',{name:'وين وجهتك؟'})).toBeVisible();
    await expect(page.getByLabel('الصعود من')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(width<=1040) {
      await page.locator('.mobile-nav summary').click();
      await expect(page.locator('.mobile-nav').getByRole('link',{name:'دخول الإدارة'})).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.mobile-nav')).not.toHaveAttribute('open','');
    }
    await page.getByRole('link',{name:'English'}).click();
    await expect(page.locator('html')).toHaveAttribute('lang','en');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test('homepage exposes localized passenger and independent portal entry points',async({page})=>{
  await page.goto('/en');
  await expect(page.locator('.home-owner').getByRole('link',{name:'Operator Login'}))
    .toHaveAttribute('href','https://darb-academic-operator.vercel.app/en');
  await expect(page.getByRole('link',{name:'Register as a bus owner'}))
    .toHaveAttribute('href','https://darb-academic-operator.vercel.app/en/register');
  await expect(page.locator('.home-admin').getByRole('link',{name:'Administration Login'}))
    .toHaveAttribute('href','https://darb-academic-admin.vercel.app/en');
  await page.locator('.account-menu summary').click();
  await page.locator('.account-menu').getByRole('link',{name:'Create account'}).click();
  await expect(page.getByRole('heading',{name:'Create account'})).toBeVisible();
  await page.locator('.account-menu summary').click();
  await page.getByRole('link',{name:'Reset password'}).click();
  await expect(page.getByRole('heading',{name:'Recover account'})).toBeVisible();
  await page.locator('.account-menu summary').click();
  await page.locator('.account-menu').getByRole('link',{name:'Sign in'}).click();
  await expect(page.getByRole('heading',{name:'Sign in'})).toBeVisible();
  await page.goto('http://127.0.0.1:3001/en/register');
  await expect(page.getByRole('heading',{name:'Create account'})).toBeVisible();
});

test('invited Babil passenger discovers the academic trip and gets a real QR ticket',async({page})=>{
  const password='Isolated integration password 2026';
  await seedBabil(db,{owner:`${password} owner`,driver:`${password} driver`,passenger:`${password} passenger`});
  await page.goto('/en');
  await expect(page.getByRole('heading',{name:'University of Babylon Transport Line'})).toHaveCount(0);
  await page.locator('.account-menu summary').click();
  await page.locator('.account-menu').getByRole('link',{name:'Sign in'}).click();
  await page.getByLabel('Email address').fill('passenger.babil@academic.darb.invalid');
  await page.getByLabel('Password').fill(`${password} passenger`);
  await page.locator('form').getByRole('button',{name:'Sign in'}).click();
  await expect(page.locator('.account-menu summary')).toContainText('Profile');
  await page.getByRole('link',{name:'Home',exact:true}).click();
  await page.getByRole('button',{name:'Find the academic trip'}).click();
  await page.getByRole('button',{name:'Choose your seat'}).click();
  await page.locator('.seat-grid button:enabled').first().click();
  await page.getByRole('button',{name:'Hold seat'}).click();
  await page.getByRole('button',{name:'Confirm booking'}).click();
  await page.getByRole('article',{name:'Choose your seat'}).getByRole('link',{name:'Tickets'}).click();
  await page.getByRole('button',{name:'Tickets',exact:true}).first().click();
  await expect(page.getByRole('img',{name:'Ticket QR code'})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).first().click();
  await expect(page.getByRole('img',{name:'Ticket QR code'})).toHaveCount(0);
  await page.goto('/en/groups');
  const line = page.getByRole('article').filter({has:page.getByRole('heading',{name:/University of Babylon Transport Line/})});
  await expect(line).toBeVisible();
  const join = line.getByRole('button',{name:'Join group'});
  if (await join.count()) await join.click();
  await expect(line.getByText('Active membership',{exact:true})).toBeVisible();
  await line.getByRole('button',{name:'Details',exact:true}).click();
  await expect(line.getByRole('heading',{name:'Bus schedule',exact:true})).toBeVisible();
});

test('Babil operator can filter the real trip table by Baghdad departure date',async({page})=>{
  const password='Isolated integration password 2026';
  const day=await seedBabil(db,{owner:`${password} owner`,driver:`${password} driver`,passenger:`${password} passenger`});
  await page.goto('http://127.0.0.1:3001/en');
  await page.getByLabel('Email address').fill('owner.babil@academic.darb.invalid');
  await page.getByLabel('Password',{exact:true}).fill(`${password} owner`);
  await page.locator('form').getByRole('button',{name:'Sign in'}).click();
  await page.getByRole('button',{name:/Babil Academic Operator/}).click();
  await page.getByRole('link',{name:'Trip scheduling',exact:true}).click();
  const board=page.locator('.trip-board');
  await board.getByLabel('Departure date').fill(day);
  await expect(board.getByRole('row').filter({hasText:/Hillah to University of Babylon/})).toBeVisible();
  await board.getByLabel('Departure date').fill(baghdadDay(new Date(Date.now()+60*86400_000)));
  await expect(board.getByText('No records.',{exact:true})).toBeVisible();
  await board.getByRole('button',{name:'Show all trips'}).click();
  await expect(board.getByRole('row').filter({hasText:/Hillah to University of Babylon/}).first()).toBeVisible();
});

test('operator and administration present separate localized sign-in surfaces',async({page})=>{
  await page.goto('http://127.0.0.1:3001/ar');
  await expect(page.getByText('بوابة المشغّل')).toBeVisible();
  await expect(page.getByRole('button',{name:'إنشاء حساب'})).toBeVisible();
  await page.goto('http://127.0.0.1:3002/en');
  await expect(page.getByText('Administration',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  await expect(page.getByRole('button',{name:'Create account'})).toHaveCount(0);
});

test('Android download pages are bilingual and withhold unapproved APKs',async({page})=>{
  await page.goto('/ar');
  await page.getByRole('link',{name:'تطبيق أندرويد'}).click();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.getByRole('heading',{name:'تطبيق درب لأندرويد'})).toBeVisible();
  await expect(page.getByRole('link',{name:'تنزيل التطبيق (APK)'})).toHaveCount(0);
  await page.getByRole('link',{name:'English'}).click();
  await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  await expect(page.getByText('An Android download is currently unavailable.')).toBeVisible();
});
