const request = require('supertest');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');
const Payment = require('../src/models/payment.model');

let app;

beforeAll(async () => {
   await connect();
   app = require('../src/app');
});

afterEach(async () => {
   await clearDatabase();
});

afterAll(async () => {
   await closeDatabase();
});

const pay = (user, amount, day, overrides = {}) => Payment.create({
   userId: user._id,
   plan: 'pro',
   billingInterval: 'monthly',
   amount,
   currency: 'usd',
   status: 'paid',
   stripeCustomerId: `cus_secret_${amount}`,
   createdAt: new Date(Date.UTC(2026, 0, day)),
   ...overrides
});

const getPayments = ({ cookie }, query = '') => request(app).get(`/api/admin/payments${query}`).set('Cookie', [cookie]);

describe('GET /api/admin/payments', () => {
   it('shows the payments of everybody, newest first, without the numbers of Stripe', async () => {
      const admin = await createAuthedUser({ role: 'admin' });
      const { user: first } = await createAuthedUser({ username: 'first', email: 'first@example.com' });
      const { user: second } = await createAuthedUser({ username: 'second', email: 'second@example.com' });
      await pay(first, 100, 1);
      await pay(second, 300, 3, { status: 'failed' });
      await pay(first, 200, 2);

      const res = await getPayments(admin);

      expect(res.status).toBe(200);
      expect(res.body.pagination).toEqual({ totalItems: 3, currentPage: 1, totalPages: 1 });
      expect(res.body.payments.map(({ user, amount, status }) => [user.username, user.email, amount, status])).toEqual([
         ['second', 'second@example.com', 300, 'failed'],
         ['first', 'first@example.com', 200, 'paid'],
         ['first', 'first@example.com', 100, 'paid']
      ]);
      expect(res.text).not.toContain('cus_secret');
   });

   it('comes in pages', async () => {
      const admin = await createAuthedUser({ role: 'admin' });
      await Promise.all([1, 2, 3, 4, 5].map((day) => pay(admin.user, day * 100, day)));

      const { body } = await getPayments(admin, '?limit=2&page=2');

      expect(body.payments.map(({ amount }) => amount)).toEqual([300, 200]);
      expect(body.pagination).toEqual({ totalItems: 5, currentPage: 2, totalPages: 3 });
   });

   it('still shows a payment when its account is deleted', async () => {
      const admin = await createAuthedUser({ role: 'admin' });
      const { user } = await createAuthedUser();
      await pay(user, 100, 1);
      await user.deleteOne();

      const { body } = await getPayments(admin);

      expect(body.payments).toHaveLength(1);
      expect(body.payments[0].user).toBeNull();
   });

   it.each(['user', 'artist'])('is closed for the role %s', async (role) => {
      const account = await createAuthedUser({ role });

      expect((await getPayments(account)).status).toBe(403);
   });

   it('is closed without a login', async () => {
      expect((await request(app).get('/api/admin/payments')).status).toBe(401);
   });
});
