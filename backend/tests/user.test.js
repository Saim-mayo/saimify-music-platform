const request = require('supertest');
const User = require('../src/models/user.model');
const { connect, closeDatabase, clearDatabase } = require('./testDb');
const { createAuthedUser } = require('./testAuth');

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

describe('Users API', () => {
   it('returns the current user profile without sensitive fields', async () => {
      const { cookie } = await createAuthedUser({ username: 'alice', email: 'alice@example.com' });

      const res = await request(app)
         .get('/api/users/me')
         .set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('alice@example.com');
      expect(res.body.user.username).toBe('alice');
      expect(res.body.user.password).toBeUndefined();
      expect(res.body.user.refreshToken).toBeUndefined();
   });

   it('updates the current user profile successfully', async () => {
      const { cookie } = await createAuthedUser({ username: 'bob', email: 'bob@example.com' });

      const res = await request(app)
         .patch('/api/users/me')
         .set('Cookie', [cookie])
         .send({ username: 'bob_new', bio: 'New bio' });

      expect(res.status).toBe(200);
      expect(res.body.updated.username).toBe('bob_new');
      expect(res.body.updated.bio).toBe('New bio');
   });

   it.each([
      ['too short', 'ab'],
      ['too long', 'a'.repeat(21)],
      ['only spaces', '   '],
      ['empty', ''],
      ['with a space', 'bob new'],
      ['with an invisible letter', 'alice\u200b'],
      ['HTML', '<b>bob</b>'],
      ['an email address', 'bob@example.com'],
      ['a number', 12345],
      ['a list', ['bobby']],
      ['null', null]
   ])('refuses a new name that is %s, like the registration', async (name, username) => {
      const { cookie, user } = await createAuthedUser({ username: 'bob' });

      const res = await request(app).patch('/api/users/me').set('Cookie', [cookie]).send({ username, bio: 'New bio' });

      expect(res.status).toBe(400);
      expect(res.body.errors[0]).toMatchObject({ path: 'username', msg: expect.stringMatching(/^Username /) });
      expect(await User.findById(user._id)).toMatchObject({ username: 'bob', bio: user.bio });
   });

   it('keeps an old name with other letters while something else changes', async () => {
      const username = 'zoë_with_a_name_from_google';
      const { cookie, user } = await createAuthedUser({ username });
      const save = (body) => request(app).patch('/api/users/me').set('Cookie', [cookie]).send(body);

      expect((await save({ username, bio: 'New bio' })).status).toBe(200);
      expect((await save({ username: ` ${username} `, bio: 'Newer bio' })).status).toBe(200);
      expect(await User.findById(user._id)).toMatchObject({ username, bio: 'Newer bio' });

      expect((await save({ username: `${username}s` })).status).toBe(400);
      expect((await save({ username: '  zoe  ' })).status).toBe(200);
      expect(await User.findById(user._id)).toMatchObject({ username: 'zoe' });
   });

   it('begins every name of a demo account with "demo_", so it takes none from real people', async () => {
      const { cookie } = await createAuthedUser({ username: 'demo_1a2b3c4d', isDemo: true });
      const save = async (body) => (
         (await request(app).patch('/api/users/me').set('Cookie', [cookie]).send(body).expect(200)).body.updated
      );

      expect(await save({ username: ' bob ' })).toMatchObject({ username: 'demo_bob' });
      // The form sends the name with every new bio.
      expect(await save({ username: 'demo_bob', bio: 'New bio' })).toMatchObject({ username: 'demo_bob', bio: 'New bio' });
      expect(await save({ username: 'a'.repeat(20) })).toMatchObject({ username: `demo_${'a'.repeat(15)}` });
   });

   it('rejects a duplicate username when updating profile', async () => {
      await createAuthedUser({ username: 'existing', email: 'existing@example.com' });
      const { cookie } = await createAuthedUser({ username: 'owner', email: 'owner@example.com' });

      const res = await request(app)
         .patch('/api/users/me')
         .set('Cookie', [cookie])
         .send({ username: 'existing' });

      expect(res.status).toBe(409);
   });

   it('returns feature flags for a free user', async () => {
      const { cookie } = await createAuthedUser({ username: 'charlie', email: 'charlie@example.com' });

      const res = await request(app)
         .get('/api/users/me/features')
         .set('Cookie', [cookie]);

      expect(res.status).toBe(200);
      expect(res.body.features).toHaveProperty('dailyPlayLimit');
      expect(res.body.features).toHaveProperty('canDownload');
      expect(res.body.features.canDownload).toBe(false);
   });

   it('submits an artist verification request and rejects duplicate requests', async () => {
      const { cookie, user } = await createAuthedUser({ username: 'dave', email: 'dave@example.com' });

      const first = await request(app)
         .post('/api/users/artist/request')
         .set('Cookie', [cookie]);

      expect(first.status).toBe(200);
      expect(first.body.message).toMatch(/Artist request submitted successfully/i);

      const second = await request(app)
         .post('/api/users/artist/request')
         .set('Cookie', [cookie]);

      expect(second.status).toBe(409);
      expect(second.body.message).toMatch(/already pending/i);

      const saved = await User.findById(user._id);
      expect(saved.artistVerification.status).toBe('pending');
   });

   it('allows a Google-only user to set a password once', async () => {
      const { cookie, user } = await createAuthedUser({
         username: 'googleuser',
         email: 'googleuser@example.com',
         googleId: 'google_123',
         provider: 'google',
         password: null
      });

      const res = await request(app)
         .patch('/api/users/set-password')
         .set('Cookie', [cookie])
         .send({ password: 'securePassword1' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const refreshed = await User.findById(user._id).select('+password');
      expect(refreshed.password).toBeDefined();
   });

   it('rejects password creation when a local password already exists', async () => {
      const { cookie } = await createAuthedUser({ username: 'localuser', email: 'localuser@example.com' });

      const res = await request(app)
         .patch('/api/users/set-password')
         .set('Cookie', [cookie])
         .send({ password: 'newPassword123' });

      expect(res.status).toBe(400);
   });
});
