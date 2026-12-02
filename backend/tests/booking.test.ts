/**
 * Integration tests: real Express app + real PostgreSQL (travelvista_test database).
 * Run with: npm test
 */
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { corsOrigins } from '../src/app.js';
import { db, pool } from '../src/db/index.js';
import { bookings, payments } from '../src/db/schema.js';
import { adminToken, app, auth, classRow, createRouteOffering, createTourOffering, offeringRow, registerCustomer } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

describe('CORS origins', () => {
  const allowed = (value: string, origin: string) =>
    corsOrigins(value).some((o) => (typeof o === 'string' ? o === origin : o.test(origin)));

  it('allows exact addresses and Vercel preview addresses that match a * pattern, and nothing else', () => {
    const cfg = 'https://travelvista.vercel.app/, https://travel-vista-website-*-jamspring01-5583.vercel.app';
    expect(allowed(cfg, 'https://travelvista.vercel.app')).toBe(true); // trailing slash in the setting is ignored
    expect(allowed(cfg, 'https://travel-vista-website-2fpp8tlat-jamspring01-5583.vercel.app')).toBe(true);
    expect(allowed(cfg, 'https://travel-vista-website-x9k2-jamspring01-5583.vercel.app')).toBe(true);
    expect(allowed(cfg, 'https://evil.vercel.app')).toBe(false);
    expect(allowed(cfg, 'https://travel-vista-website-a.b-jamspring01-5583.vercel.app')).toBe(false); // * never spans a dot
    expect(allowed(cfg, 'https://travel-vista-website-x-jamspring01-5583.vercel.app.evil.com')).toBe(false);
    expect(allowed(cfg, 'http://travelvista.vercel.app')).toBe(false);
  });

  it('sends CORS headers for an allowed preview address', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

describe('auth & permissions', () => {
  it('public registration always creates a customer and rejects a role field', async () => {
    const ok = await registerCustomer();
    expect(ok.user.role).toBe('customer');
    const sneaky = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Mallory', email: 'mallory@example.com', password: 'password123', role: 'admin' });
    expect(sneaky.status).toBe(400);
  });

  it('validates input and hashes passwords', async () => {
    const bad = await request(app).post('/api/auth/register').send({ name: 'A', email: 'not-an-email', password: 'short' });
    expect(bad.status).toBe(400);
    const { email } = await registerCustomer();
    const [row] = (await db.execute(`select password_hash from users where email = '${email}'`)).rows as { password_hash: string }[];
    expect(row.password_hash).not.toContain('password123');
    expect(row.password_hash.startsWith('$2')).toBe(true);
  });

  it('requires login to book and blocks customers from admin routes', async () => {
    const { offering } = await createTourOffering();
    expect((await request(app).post('/api/bookings').send({ offeringId: offering.id, quantity: 1 })).status).toBe(401);
    const c = await registerCustomer();
    expect((await request(app).get('/api/admin/stats').set(auth(c.token))).status).toBe(403);
    const adminTok = await adminToken();
    expect((await request(app).get('/api/admin/stats').set(auth(adminTok))).status).toBe(200);
  });
});

describe('checkout', () => {
  it('successful checkout reserves availability and saves booking + payment together', async () => {
    const { offering } = await createTourOffering({ capacity: 5, pricePaise: 1_000_000 });
    const c = await registerCustomer();
    const res = await request(app)
      .post('/api/bookings')
      .set(auth(c.token))
      .send({ offeringId: offering.id, quantity: 2, simulatePayment: 'success' });
    expect(res.status).toBe(201);
    expect(res.body.booking.status).toBe('confirmed');
    expect(res.body.booking.reference).toMatch(/^TV-[A-Z0-9]{8}$/);
    // Server-side totals: 2 x ₹10,000 + 5% GST
    expect(res.body.booking.subtotalPaise).toBe(2_000_000);
    expect(res.body.booking.taxPaise).toBe(100_000);
    expect(res.body.booking.totalPaise).toBe(2_100_000);
    expect(res.body.payment).toMatchObject({ type: 'charge', status: 'success', amountPaise: 2_100_000 });
    expect((await offeringRow(offering.id)).booked_count).toBe(2);
  });

  it('failed payment does not consume availability or create a confirmed booking', async () => {
    const { offering } = await createTourOffering({ capacity: 3 });
    const c = await registerCustomer();
    const res = await request(app)
      .post('/api/bookings')
      .set(auth(c.token))
      .send({ offeringId: offering.id, quantity: 2, simulatePayment: 'failure' });
    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('PAYMENT_FAILED');
    expect((await offeringRow(offering.id)).booked_count).toBe(0);
    const rows = await db.select().from(bookings).where(eq(bookings.offeringId, offering.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('payment_failed');
    const pays = await db.select().from(payments).where(eq(payments.bookingId, rows[0].id));
    expect(pays).toHaveLength(1);
    expect(pays[0].status).toBe('failed');
  });

  it('rejects quantity above remaining and sold-out offerings with clear messages', async () => {
    const { offering } = await createTourOffering({ capacity: 2 });
    const c = await registerCustomer();
    const tooMany = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 3 });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.message).toMatch(/Only 2/);
    await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 2 }).expect(201);
    const soldOut = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 });
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error.code).toBe('SOLD_OUT');
    expect(soldOut.body.error.message).toMatch(/sold out/i);
  });

  it('simultaneous attempts for the last spot: exactly one succeeds', async () => {
    const { offering } = await createTourOffering({ capacity: 1 });
    const customers = await Promise.all(Array.from({ length: 8 }, (_, i) => registerCustomer(`Racer ${i}`)));
    const results = await Promise.all(
      customers.map((c) =>
        request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1, simulatePayment: 'success' }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    expect((await offeringRow(offering.id)).booked_count).toBe(1);
    const confirmed = await db.select().from(bookings).where(and(eq(bookings.offeringId, offering.id), eq(bookings.status, 'confirmed')));
    expect(confirmed).toHaveLength(1);
  });
});

describe('changing and cancelling bookings', () => {
  it('quantity increase charges the difference and decrease refunds it', async () => {
    const { offering } = await createTourOffering({ capacity: 5, pricePaise: 500_000 });
    const c = await registerCustomer();
    const created = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 });
    const id = created.body.booking.id;

    const up = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 3 });
    expect(up.status).toBe(200);
    expect(up.body.booking.quantity).toBe(3);
    expect(up.body.booking.totalPaise).toBe(1_575_000);
    expect(up.body.payment).toMatchObject({ type: 'charge', amountPaise: 1_050_000 });
    expect((await offeringRow(offering.id)).booked_count).toBe(3);

    const down = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 2 });
    expect(down.status).toBe(200);
    expect(down.body.payment).toMatchObject({ type: 'refund', amountPaise: 525_000 });
    expect((await offeringRow(offering.id)).booked_count).toBe(2);

    const tooMany = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 6 });
    expect(tooMany.status).toBe(409);

    // Failed payment on an increase leaves everything unchanged
    const failed = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 4, simulatePayment: 'failure' });
    expect(failed.status).toBe(402);
    expect((await offeringRow(offering.id)).booked_count).toBe(2);
  });

  it('cancellation restores availability and refunds exactly once (sequential and concurrent)', async () => {
    const { offering } = await createTourOffering({ capacity: 4, pricePaise: 200_000 });
    const c = await registerCustomer();
    const created = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 3 });
    const id = created.body.booking.id;
    expect((await offeringRow(offering.id)).booked_count).toBe(3);

    // Fire three cancels at the same time
    const results = await Promise.all([1, 2, 3].map(() => request(app).post(`/api/bookings/${id}/cancel`).set(auth(c.token))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);

    // And once more afterwards
    const again = await request(app).post(`/api/bookings/${id}/cancel`).set(auth(c.token));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_CANCELLED');

    expect((await offeringRow(offering.id)).booked_count).toBe(0);
    const refunds = await db.select().from(payments).where(and(eq(payments.bookingId, id), eq(payments.type, 'refund')));
    expect(refunds).toHaveLength(1);
    expect(refunds[0].amountPaise).toBe(created.body.booking.totalPaise);

    const changeAfterCancel = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 1 });
    expect(changeAfterCancel.status).toBe(409);
  });

  it('rejects changes and cancellation after the offering has started', async () => {
    const { offering } = await createTourOffering({ capacity: 5, startInDays: 10 });
    const c = await registerCustomer();
    const created = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 });
    const id = created.body.booking.id;
    // Move the departure into the past (simulates time passing)
    await db.execute(`update offerings set start_at = now() - interval '1 day' where id = ${offering.id}`);
    const change = await request(app).patch(`/api/bookings/${id}`).set(auth(c.token)).send({ quantity: 2 });
    expect(change.status).toBe(409);
    expect(change.body.error.code).toBe('OFFERING_STARTED');
    const cancel = await request(app).post(`/api/bookings/${id}/cancel`).set(auth(c.token));
    expect(cancel.status).toBe(409);
  });

  it("denies one customer access to another customer's booking", async () => {
    const { offering } = await createTourOffering();
    const owner = await registerCustomer('Owner');
    const intruder = await registerCustomer('Intruder');
    const created = await request(app).post('/api/bookings').set(auth(owner.token)).send({ offeringId: offering.id, quantity: 1 });
    const id = created.body.booking.id;

    expect((await request(app).get(`/api/bookings/${id}`).set(auth(intruder.token))).status).toBe(403);
    expect((await request(app).patch(`/api/bookings/${id}`).set(auth(intruder.token)).send({ quantity: 2 })).status).toBe(403);
    expect((await request(app).post(`/api/bookings/${id}/cancel`).set(auth(intruder.token))).status).toBe(403);
    const list = await request(app).get('/api/bookings').set(auth(intruder.token));
    expect(list.body.bookings.find((b: { id: number }) => b.id === id)).toBeUndefined();
    // Owner's booking is untouched
    expect((await request(app).get(`/api/bookings/${id}`).set(auth(owner.token))).body.booking.status).toBe('confirmed');
  });
});

describe('bus and train travel', () => {
  it('books a bus and a train like any other offering', async () => {
    const bus = await createRouteOffering('bus', { capacity: 3, pricePaise: 79_900 });
    const train = await createRouteOffering('train', { capacity: 2, pricePaise: 88_500 });
    const c = await registerCustomer();
    const b = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: bus.offering.id, quantity: 2 });
    expect(b.status).toBe(201);
    expect(b.body.booking.totalPaise).toBe(167_790); // 2 x 799 + 5% GST
    await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: train.offering.id, quantity: 2 }).expect(201);
    const soldOut = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: train.offering.id, quantity: 1 });
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error.message).toBe('Sorry, this train is sold out.');
  });

  it('filters public listings by mode and departure city', async () => {
    const { offering } = await createRouteOffering('train', { from: 'Uniqueville' });
    const trains = await request(app).get('/api/offerings').query({ type: 'train', departureCity: 'uniqueville' });
    expect(trains.status).toBe(200);
    expect(trains.body.offerings.map((o: { id: number }) => o.id)).toEqual([offering.id]);
    expect(trains.body.offerings[0].route.mode).toBe('train');
    const buses = await request(app).get('/api/offerings').query({ type: 'bus', departureCity: 'uniqueville' });
    expect(buses.body.offerings).toHaveLength(0);
    const cities = await request(app).get('/api/departure-cities').query({ mode: 'train' });
    expect(cities.body.cities).toContain('Uniqueville');
    expect((await request(app).get('/api/offerings').query({ type: 'hotel' })).status).toBe(400);
  });

  it('an offering type must match its route mode (API and database)', async () => {
    const { route } = await createRouteOffering('bus');
    const adminTok = await adminToken();
    const res = await request(app)
      .post('/api/admin/offerings')
      .set(auth(adminTok))
      .send({ type: 'train', parentId: route.id, startAt: new Date(Date.now() + 9 * 86_400_000).toISOString(), endAt: new Date(Date.now() + 10 * 86_400_000).toISOString(), pricePaise: 50_000, capacity: 10 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TYPE_MISMATCH');
    // Even raw SQL is refused by the composite foreign key (route_id, type) -> transport_routes (id, mode)
    await expect(
      db.execute(`insert into offerings (type, route_id, start_at, end_at, price_paise, capacity) values ('train', ${route.id}, now() + interval '9 days', now() + interval '10 days', 50000, 10)`),
    ).rejects.toThrow();
    const ok = await request(app)
      .post('/api/admin/offerings')
      .set(auth(adminTok))
      .send({ type: 'bus', parentId: route.id, startAt: new Date(Date.now() + 9 * 86_400_000).toISOString(), endAt: new Date(Date.now() + 10 * 86_400_000).toISOString(), pricePaise: 50_000, capacity: 10 });
    expect(ok.status).toBe(201);
    expect(ok.body.offering.type).toBe('bus');
  });
});

describe('travel classes', () => {
  const trainClasses = [
    { code: 'UR', pricePaise: 15_000, capacity: 50 },
    { code: 'SL', pricePaise: 40_000, capacity: 2 },
    { code: '3A', pricePaise: 100_000, capacity: 4 },
    { code: '1A', pricePaise: 240_000, capacity: 1 },
  ];

  it('books a chosen class at that class price and only uses that class inventory', async () => {
    const { offering } = await createRouteOffering('train', { classes: trainClasses });
    const c = await registerCustomer();
    const res = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, fareClass: '1A', quantity: 1 });
    expect(res.status).toBe(201);
    expect(res.body.booking.unitPricePaise).toBe(240_000);
    expect((await classRow(offering.id, '1A')).booked_count).toBe(1);
    expect((await classRow(offering.id, 'SL')).booked_count).toBe(0);
    expect((await offeringRow(offering.id)).booked_count).toBe(1);

    // 1A is now sold out, but Sleeper still has berths
    const soldOut = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, fareClass: '1A', quantity: 1 });
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error.message).toBe('Sorry, AC First Class is sold out on this train.');
    await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, fareClass: 'SL', quantity: 2 }).expect(201);
    const unreserved = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, fareClass: 'ur', quantity: 3 });
    expect(unreserved.status).toBe(201);
    expect(unreserved.body.booking.totalPaise).toBe(47_250); // 3 x Rs150 + 5% GST
    expect((await offeringRow(offering.id)).booked_count).toBe(6);

    const listing = await request(app).get(`/api/offerings/${offering.id}`);
    expect(listing.body.offering.fareClasses.map((f: { code: string }) => f.code)).toEqual(['UR', 'SL', '3A', '1A']);
  });

  it('requires a class when there are several, and rejects classes the train does not run', async () => {
    const { offering } = await createRouteOffering('train', { classes: trainClasses });
    const c = await registerCustomer();
    const none = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 });
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe('CLASS_REQUIRED');
    const wrong = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, fareClass: '2A', quantity: 1 });
    expect(wrong.body.error.code).toBe('CLASS_NOT_OFFERED');
    const quote = await request(app).get('/api/bookings/quote').query({ offeringId: offering.id, fareClass: '3A', quantity: 2 }).set(auth(c.token));
    expect(quote.body.price.subtotalPaise).toBe(200_000);
  });

  it('last berth in a class: simultaneous attempts, exactly one wins; cancelling restores that class', async () => {
    const { offering } = await createRouteOffering('train', { classes: trainClasses });
    const racers = await Promise.all(Array.from({ length: 6 }, (_, i) => registerCustomer(`Racer ${i}`)));
    const results = await Promise.all(
      racers.map((r) => request(app).post('/api/bookings').set(auth(r.token)).send({ offeringId: offering.id, fareClass: '1A', quantity: 1 })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await classRow(offering.id, '1A')).booked_count).toBe(1);
    const winner = results.find((r) => r.status === 201)!;
    const owner = racers[results.indexOf(winner)];
    await request(app).post(`/api/bookings/${winner.body.booking.id}/cancel`).set(auth(owner.token)).expect(200);
    expect((await classRow(offering.id, '1A')).booked_count).toBe(0);
    expect((await offeringRow(offering.id)).booked_count).toBe(0);
  });

  it('admin creates offerings with classes and edits each class', async () => {
    const { route } = await createRouteOffering('flight');
    const adminTok = await adminToken();
    const start = new Date(Date.now() + 20 * 86_400_000);
    const created = await request(app)
      .post('/api/admin/offerings')
      .set(auth(adminTok))
      .send({
        type: 'flight', parentId: route.id, startAt: start.toISOString(), endAt: new Date(start.getTime() + 7_200_000).toISOString(),
        classes: [{ code: 'ECONOMY', pricePaise: 450_000, capacity: 60 }, { code: 'BUSINESS', pricePaise: 1_500_000, capacity: 8 }],
      });
    expect(created.status).toBe(201);
    const o = created.body.offering;
    expect(o.capacity).toBe(68);
    expect(o.pricePaise).toBe(450_000); // "from" price = cheapest class
    const bad = await request(app).post('/api/admin/offerings').set(auth(adminTok)).send({
      type: 'flight', parentId: route.id, startAt: start.toISOString(), endAt: new Date(start.getTime() + 7_200_000).toISOString(),
      classes: [{ code: 'SL', pricePaise: 1000, capacity: 1 }],
    });
    expect(bad.body.error.code).toBe('BAD_CLASS');

    const c = await registerCustomer();
    await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: o.id, fareClass: 'BUSINESS', quantity: 3 }).expect(201);
    const business = o.fareClasses.find((f: { code: string }) => f.code === 'BUSINESS');
    const tooLow = await request(app).patch(`/api/admin/fare-classes/${business.id}`).set(auth(adminTok)).send({ capacity: 2 });
    expect(tooLow.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    const ok = await request(app).patch(`/api/admin/fare-classes/${business.id}`).set(auth(adminTok)).send({ capacity: 3, pricePaise: 1_600_000 });
    expect(ok.status).toBe(200);
    expect(ok.body.offering.capacity).toBe(63);
    // Multi-class offerings can't be edited with a single price/capacity
    expect((await request(app).patch(`/api/admin/offerings/${o.id}`).set(auth(adminTok)).send({ capacity: 10 })).body.error.code).toBe('MULTI_CLASS');
    const added = await request(app).post(`/api/admin/offerings/${o.id}/classes`).set(auth(adminTok)).send({ code: 'FIRST', pricePaise: 3_000_000, capacity: 4 });
    expect(added.status).toBe(201);
    expect(added.body.offering.fareClasses.map((f: { code: string }) => f.code)).toEqual(['ECONOMY', 'BUSINESS', 'FIRST']);
  });
});

describe('admin rules', () => {
  it('rejects capacity below the quantity already booked, and deactivation keeps history', async () => {
    const { offering } = await createTourOffering({ capacity: 5 });
    const c = await registerCustomer();
    await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 3 }).expect(201);
    const adminTok = await adminToken();
    const tooLow = await request(app).patch(`/api/admin/offerings/${offering.id}`).set(auth(adminTok)).send({ capacity: 2 });
    expect(tooLow.status).toBe(409);
    expect(tooLow.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    const ok = await request(app).patch(`/api/admin/offerings/${offering.id}`).set(auth(adminTok)).send({ capacity: 3, pricePaise: 1_234_500 });
    expect(ok.status).toBe(200);
    expect(ok.body.offering.remaining).toBe(0);

    const off = await request(app).patch(`/api/admin/offerings/${offering.id}`).set(auth(adminTok)).send({ isActive: false });
    expect(off.status).toBe(200);
    const mine = await request(app).get('/api/bookings').set(auth(c.token));
    expect(mine.body.bookings).toHaveLength(1);
    expect(mine.body.bookings[0].unitPricePaise).toBe(1_000_000); // price at booking time is preserved
  });

  it('filters bookings by trip phase and lets an admin cancel with a refund', async () => {
    const upcoming = await createTourOffering({ capacity: 5 });
    const past = await createTourOffering({ capacity: 5 });
    const c = await registerCustomer();
    const b1 = (await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: upcoming.offering.id, quantity: 2 })).body.booking;
    const b2 = (await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: past.offering.id, quantity: 1 })).body.booking;
    await db.execute(`update offerings set start_at = now() - interval '6 days', end_at = now() - interval '3 days' where id = ${past.offering.id}`);
    const adminTok = await adminToken();

    const ids = async (phase: string) =>
      (await request(app).get('/api/admin/bookings').query({ phase, q: c.email }).set(auth(adminTok))).body.bookings.map((b: { id: number }) => b.id);
    expect(await ids('upcoming')).toEqual([b1.id]);
    expect(await ids('completed')).toEqual([b2.id]);
    expect(await ids('in_progress')).toEqual([]);

    // Customers cannot use the admin cancel endpoint
    expect((await request(app).post(`/api/admin/bookings/${b1.id}/cancel`).set(auth(c.token))).status).toBe(403);
    const cancelled = await request(app).post(`/api/admin/bookings/${b1.id}/cancel`).set(auth(adminTok));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.refundPaise).toBe(b1.totalPaise);
    expect(cancelled.body.payment.description).toMatch(/admin/);
    expect((await offeringRow(upcoming.offering.id)).booked_count).toBe(0);
    expect((await request(app).post(`/api/admin/bookings/${b1.id}/cancel`).set(auth(adminTok))).status).toBe(409);
    // A completed trip cannot be cancelled
    expect((await request(app).post(`/api/admin/bookings/${b2.id}/cancel`).set(auth(adminTok))).status).toBe(409);

    const stats = await request(app).get('/api/admin/stats').set(auth(adminTok));
    expect(stats.body.bookings.completed).toBeGreaterThanOrEqual(1);
  });

  it('accepts only Instagram post/reel links for tours', async () => {
    const { tour } = await createTourOffering();
    const adminTok = await adminToken();
    const bad = await request(app).patch(`/api/admin/tours/${tour.id}`).set(auth(adminTok)).send({ instagramUrl: 'https://evil.example.com/x' });
    expect(bad.status).toBe(400);
    const ok = await request(app).patch(`/api/admin/tours/${tour.id}`).set(auth(adminTok)).send({ instagramUrl: 'https://www.instagram.com/p/DW6-ClwkllI/' });
    expect(ok.status).toBe(200);
    expect(ok.body.tour.instagramUrl).toBe('https://www.instagram.com/p/DW6-ClwkllI/');
    const cleared = await request(app).patch(`/api/admin/tours/${tour.id}`).set(auth(adminTok)).send({ instagramUrl: '' });
    expect(cleared.body.tour.instagramUrl).toBeNull();
  });

  it('admin can switch a trip between Upcoming and Completed, and back to automatic', async () => {
    const { offering } = await createTourOffering({ capacity: 5 });
    const c = await registerCustomer();
    const booking = (await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 })).body.booking;
    const adminTok = await adminToken();
    const mine = async () => (await request(app).get(`/api/bookings/${booking.id}`).set(auth(c.token))).body.booking;
    const inPhase = async (phase: string) =>
      (await request(app).get('/api/admin/bookings').query({ phase, q: c.email }).set(auth(adminTok))).body.bookings.length;

    expect((await mine()).displayStatus).toBe('Upcoming');
    const done = await request(app).patch(`/api/admin/bookings/${booking.id}/phase`).set(auth(adminTok)).send({ phase: 'completed' });
    expect(done.status).toBe(200);
    expect(done.body.booking.displayStatus).toBe('Completed');
    expect(await inPhase('completed')).toBe(1);
    expect(await inPhase('upcoming')).toBe(0);
    // Marked completed: customer can no longer change or cancel it, but can now review it
    expect((await mine()).canModify).toBe(false);
    expect((await request(app).post(`/api/bookings/${booking.id}/cancel`).set(auth(c.token))).body.error.code).toBe('TRIP_COMPLETED');
    expect((await request(app).post('/api/reviews').set(auth(c.token)).send({ bookingId: booking.id, rating: 4, comment: 'Great trip!' })).status).toBe(201);

    // And back: Upcoming, then automatic (dates decide)
    expect((await request(app).patch(`/api/admin/bookings/${booking.id}/phase`).set(auth(adminTok)).send({ phase: 'upcoming' })).body.booking.displayStatus).toBe('Upcoming');
    expect((await mine()).canModify).toBe(true);
    await db.execute(`update offerings set start_at = now() - interval '5 days', end_at = now() - interval '2 days' where id = ${offering.id}`);
    expect((await mine()).displayStatus).toBe('Upcoming'); // override still wins over the dates
    await request(app).patch(`/api/admin/bookings/${booking.id}/phase`).set(auth(adminTok)).send({ phase: 'auto' }).expect(200);
    expect((await mine()).displayStatus).toBe('Completed');

    // Customers cannot use it; cancelled bookings have no trip phase
    expect((await request(app).patch(`/api/admin/bookings/${booking.id}/phase`).set(auth(c.token)).send({ phase: 'upcoming' })).status).toBe(403);
  });

  it('admins can add admins and change roles, but not demote themselves', async () => {
    const adminTok = await adminToken();
    const me = (await request(app).get('/api/auth/me').set(auth(adminTok))).body.user;
    const created = await request(app).post('/api/admin/users').set(auth(adminTok)).send({ name: 'Second Admin', email: `second-${Date.now()}@example.com`, password: 'password123' });
    expect(created.status).toBe(201);
    expect(created.body.user.role).toBe('admin');
    const login = await request(app).post('/api/auth/login').send({ email: created.body.user.email, password: 'password123' });
    expect(login.body.user.role).toBe('admin');

    const c = await registerCustomer();
    expect((await request(app).patch(`/api/admin/users/${c.user.id}/role`).set(auth(adminTok)).send({ role: 'admin' })).body.user.role).toBe('admin');
    expect((await request(app).patch(`/api/admin/users/${c.user.id}/role`).set(auth(adminTok)).send({ role: 'customer' })).body.user.role).toBe('customer');
    const self = await request(app).patch(`/api/admin/users/${me.id}/role`).set(auth(adminTok)).send({ role: 'customer' });
    expect(self.status).toBe(409);
    expect(self.body.error.code).toBe('SELF_DEMOTE');
    expect((await request(app).post('/api/admin/users').set(auth(c.token)).send({ name: 'Nope', email: 'nope@example.com', password: 'password123' })).status).toBe(403);
  });

  it('dashboard revenue equals charges minus refunds', async () => {
    const adminTok = await adminToken();
    const stats = await request(app).get('/api/admin/stats').set(auth(adminTok));
    const sums = (await db.execute(`select
        coalesce(sum(amount_paise) filter (where type='charge' and status='success'),0)::int as c,
        coalesce(sum(amount_paise) filter (where type='refund' and status='success'),0)::int as r from payments`)).rows[0] as { c: number; r: number };
    expect(stats.body.netRevenuePaise).toBe(sums.c - sums.r);
  });
});

describe('photo upload', () => {
  // 1x1 transparent PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

  it('admin uploads a destination photo; it is saved and served; bad files and customers are rejected', async () => {
    const { dest } = await createTourOffering();
    const adminTok = await adminToken();
    const res = await request(app).post(`/api/admin/destinations/${dest.id}/photo`).set(auth(adminTok)).attach('photo', png, { filename: 'agra.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.destination.imageUrl).toMatch(/^\/uploads\/[0-9a-f-]+\.png$/);
    const served = await request(app).get(res.body.destination.imageUrl);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');

    const text = await request(app).post(`/api/admin/destinations/${dest.id}/photo`).set(auth(adminTok)).attach('photo', Buffer.from('hello'), { filename: 'x.txt', contentType: 'text/plain' });
    expect(text.status).toBe(400);
    const c = await registerCustomer();
    expect((await request(app).post(`/api/admin/destinations/${dest.id}/photo`).set(auth(c.token)).attach('photo', png, { filename: 'a.png', contentType: 'image/png' })).status).toBe(403);
  });
});

describe('reviews & enquiries', () => {
  it('allows one review per customer per completed tour', async () => {
    const { offering } = await createTourOffering({ capacity: 5 });
    const c = await registerCustomer();
    const created = await request(app).post('/api/bookings').set(auth(c.token)).send({ offeringId: offering.id, quantity: 1 });
    const id = created.body.booking.id;
    const early = await request(app).post('/api/reviews').set(auth(c.token)).send({ bookingId: id, rating: 5, comment: 'Lovely trip!' });
    expect(early.status).toBe(409);
    await db.execute(`update offerings set start_at = now() - interval '5 days', end_at = now() - interval '2 days' where id = ${offering.id}`);
    const first = await request(app).post('/api/reviews').set(auth(c.token)).send({ bookingId: id, rating: 5, comment: 'Lovely trip!' });
    expect(first.status).toBe(201);
    const second = await request(app).post('/api/reviews').set(auth(c.token)).send({ bookingId: id, rating: 4, comment: 'Second try' });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_REVIEWED');
  });

  it('saves contact enquiries', async () => {
    const res = await request(app)
      .post('/api/enquiries')
      .send({ name: 'Asha', email: 'asha@example.com', subject: 'Group booking', message: 'Do you offer discounts for 12 people?' });
    expect(res.status).toBe(201);
    const bad = await request(app).post('/api/enquiries').send({ name: 'A', email: 'x', subject: '', message: '' });
    expect(bad.status).toBe(400);
  });
});
