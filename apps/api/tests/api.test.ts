import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server.js';
import { database, initializeSeedData } from '../src/db.js';

describe('Build-Empire API', () => {
  beforeEach(async () => {
    await database.reset();
    await initializeSeedData();
  });

  it('supports signup/login/create appointment/generate AI summary', async () => {
    const { app } = createApp();

    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'client1@example.com',
        password: 'ClientPass123!',
        fullName: 'Client One',
        preferredDates: [{ date: '2026-05-30', timeSlots: ['10:00'] }],
      });
    expect(signupRes.status).toBe(201);
    const token = signupRes.body.token;

    const appointmentRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        topic: 'I need to discuss product strategy and AI roadmap.',
        preferredDates: [{ date: '2026-06-01', timeSlots: ['11:00'] }],
      });

    expect(appointmentRes.status).toBe(201);
    const appointmentId = appointmentRes.body.id;

    const aiRes = await request(app)
      .post('/api/ai/deepseek')
      .set('Authorization', `Bearer ${token}`)
      .send({
        appointmentId,
        prompt: 'I want help with scaling my startup and choosing a go-to-market approach.',
      });

    expect(aiRes.status).toBe(200);
    expect(aiRes.body.attachments).toHaveLength(2);
    expect(aiRes.body.content).toContain('Meeting Brief');
  });

  it('allows admin login with default credentials', async () => {
    const { app } = createApp();
    const adminRes = await request(app).post('/api/auth/admin-login').send({
      username: 'GivenchiCodes',
      password: 'Givenchi1@@@@@',
    });

    expect(adminRes.status).toBe(200);
    expect(adminRes.body.role).toBe('admin');
  });

  it('enforces pending-only reschedule and supports admin superuser creation', async () => {
    const { app } = createApp();

    const clientSignup = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'client2@example.com',
        password: 'ClientPass123!',
        fullName: 'Client Two',
        preferredDates: [{ date: '2026-07-01', timeSlots: ['10:00'] }],
      });

    const clientToken = clientSignup.body.token;
    const createAppointment = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        topic: 'Need advisory on expansion planning and execution.',
        preferredDates: [{ date: '2026-07-02', timeSlots: ['11:00'] }],
      });

    const appointmentId = createAppointment.body.id;

    const adminLogin = await request(app).post('/api/auth/admin-login').send({
      username: 'GivenchiCodes',
      password: 'Givenchi1@@@@@',
    });
    const adminToken = adminLogin.body.token;

    const newSuperuser = await request(app)
      .post('/api/admin/superusers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Enterprise Expert',
        email: 'enterprise.expert@example.com',
        password: 'EnterprisePass123!',
        rank: 'Principal Consultant',
        specializations: ['Scale', 'Finance'],
      });
    expect(newSuperuser.status).toBe(201);

    const decision = await request(app)
      .post(`/api/admin/appointments/${appointmentId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', adminDecidedDateTime: '2026-07-02T11:00:00Z' });
    expect(decision.status).toBe(200);

    const reschedule = await request(app)
      .post(`/api/appointments/${appointmentId}/reschedule`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ proposedDates: [{ date: '2026-07-04', timeSlots: ['14:00'] }] });
    expect(reschedule.status).toBe(409);
  });

  it('shares approved deepseek briefs with client and superuser inboxes', async () => {
    const { app } = createApp();

    const clientSignup = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'client3@example.com',
        password: 'ClientPass123!',
        fullName: 'Client Three',
        preferredDates: [{ date: '2026-08-01', timeSlots: ['09:30'] }],
      });

    const clientToken = clientSignup.body.token;
    const createAppointment = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        topic: 'Need an approved strategy session for product launch execution.',
        preferredDates: [{ date: '2026-08-03', timeSlots: ['13:00'] }],
      });

    const appointmentId = createAppointment.body.id;

    const adminLogin = await request(app).post('/api/auth/admin-login').send({
      username: 'GivenchiCodes',
      password: 'Givenchi1@@@@@',
    });
    const adminToken = adminLogin.body.token;

    const decision = await request(app)
      .post(`/api/admin/appointments/${appointmentId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', adminDecidedDateTime: '2026-08-03T13:00:00Z' });

    expect(decision.status).toBe(200);
    expect(decision.body.appointment.status).toBe('APPROVED');

    const clientInbox = await request(app)
      .get('/api/inbox')
      .set('Authorization', `Bearer ${clientToken}`);

    expect(clientInbox.status).toBe(200);
    expect(clientInbox.body.messages.length).toBeGreaterThan(0);
    expect(clientInbox.body.messages[0].attachments).toHaveLength(2);
    expect(clientInbox.body.messages[0].body).toContain('Meeting Brief');

    const superuserLogin = await request(app).post('/api/auth/superuser-login').send({
      email: 'superuser@example.com',
      password: 'TempSuper123!',
    });
    const superuserToken = superuserLogin.body.token;

    const superuserInbox = await request(app)
      .get('/api/inbox')
      .set('Authorization', `Bearer ${superuserToken}`);

    expect(superuserInbox.status).toBe(200);
    expect(superuserInbox.body.messages.length).toBeGreaterThan(0);
    expect(superuserInbox.body.messages[0].attachments).toHaveLength(2);
    expect(superuserInbox.body.messages[0].body).toContain('Recommended Answers');

    const attachment = clientInbox.body.messages[0].attachments[0];
    const download = await request(app)
      .get(`/api/attachments/${appointmentId}/${attachment.id}`)
      .set('Authorization', `Bearer ${clientToken}`);

    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toContain(attachment.fileName);
  });

  it('rejects protected API access without a bearer token', async () => {
    const { app } = createApp();

    const profile = await request(app).get('/api/me');
    const appointments = await request(app).get('/api/appointments');

    expect(profile.status).toBe(401);
    expect(appointments.status).toBe(401);
  });

  it('persists an appointment reminder timestamp', async () => {
    const appointment = await database.createAppointment({
      clientId: 'client-reminder-test',
      adminId: 'admin-reminder-test',
      status: 'APPROVED',
      topic: 'Reminder persistence test',
      preferredDates: [{ date: '2026-09-01', timeSlots: ['10:00'] }],
      adminDecidedDateTime: '2026-09-01T10:00:00Z',
      attachments: [],
      summaryEmailStatus: 'PENDING',
    });

    const reminderSentAt = '2026-08-31T10:00:00.000Z';
    await database.updateAppointment(appointment.id, { reminderSentAt });

    const saved = await database.findAppointmentById(appointment.id);
    expect(saved?.reminderSentAt).toBe(reminderSentAt);
  });
});
