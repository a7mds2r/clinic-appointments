import { afterEach, describe, expect, it } from 'vitest';
import { isCrossSite } from '../src/lib/http';
import { appointmentMessage, panelButtons } from '../src/lib/panel';
import { makeSession, readSession, sessionConfigured } from '../src/lib/session';

const appointment = {
  id: 1,
  token: 'AbCdEfGhIjKl',
  appt_date: '2027-01-05',
  start_min: 1020,
  end_min: 1040,
  status: 'booked' as const,
  patient_name: '<b>اختراق</b> & co',
  patient_phone: '01000000000',
  patient_email: null,
  notes: '<a href="http://evil.example">اضغط</a>',
  cancel_reason: null,
  doctor_id: 1,
  doctor_name: 'د. سارة',
  doctor_specialty: 'أسنان',
  service_id: 1,
  service_name: 'كشف',
  created_at: '2027-01-01T10:00:00Z',
};

describe('session key', () => {
  afterEach(() => {
    process.env.SESSION_SECRET = 'a-test-secret-value-0123456789';
  });

  it('signs and reads a session when a key is configured', () => {
    process.env.SESSION_SECRET = 'a-test-secret-value-0123456789';
    const cookie = makeSession(7, 1);
    expect(cookie).toBeTruthy();
    expect(readSession(cookie)).toBe(7);
  });

  it('refuses to sign or read anything when SESSION_SECRET is missing', () => {
    delete process.env.SESSION_SECRET;
    expect(sessionConfigured()).toBe(false);
    expect(makeSession(1, 1)).toBeNull();
    expect(readSession('9999999999999.1.whatever')).toBeNull();
  });

  it('refuses the published placeholder as a key', () => {
    process.env.SESSION_SECRET = 'dev-session-secret-change-me';
    expect(sessionConfigured()).toBe(false);
    expect(makeSession(1, 1)).toBeNull();
  });

  it('rejects a cookie signed with another key and an expired one', () => {
    process.env.SESSION_SECRET = 'a-test-secret-value-0123456789';
    const good = makeSession(3, 1) as string;
    const parts = good.split('.');
    expect(readSession(`${parts[0]}.${parts[1]}.deadbeef`)).toBeNull();
    const expired = `${Date.now() - 1000}.3.${parts[2]}`;
    expect(readSession(expired)).toBeNull();
  });
});

describe('cross-site requests', () => {
  const make = (headers: Record<string, string>) =>
    new Request('https://clinic.example/api/clinic/action', { method: 'POST', headers });

  it('flags another origin', () => {
    expect(isCrossSite(make({ origin: 'https://evil.example' }))).toBe(true);
  });

  it('allows the same origin', () => {
    expect(isCrossSite(make({ origin: 'https://clinic.example' }))).toBe(false);
  });

  it('allows a request with no Origin (curl, Telegram)', () => {
    expect(isCrossSite(make({}))).toBe(false);
  });
});

describe('Telegram message escaping', () => {
  it('escapes patient text instead of letting it become markup', () => {
    const text = appointmentMessage(appointment, { event: 'new', clinicName: 'العيادة' });
    expect(text).not.toContain('<b>اختراق</b>');
    expect(text).toContain('&lt;b&gt;اختراق&lt;/b&gt;');
    expect(text).not.toContain('<a href="http://evil.example">');
    expect(text).toContain('&lt;a href=');
  });

  it('keeps the buttons to an id, never patient data', () => {
    const buttons = panelButtons(appointment, { clinicName: 'العيادة' });
    const data = buttons.flat().map((button) => button.callback_data).filter(Boolean) as string[];
    expect(data.length).toBeGreaterThan(0);
    for (const value of data) expect(value).toMatch(/^[ap]:[a-z_]+:\d+$|^p:\d+:\d{4}-\d{2}-\d{2}:\d+$/);
  });
});
