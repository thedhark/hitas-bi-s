import { expect, test, type APIRequestContext } from '@playwright/test';

const platformAdminEmail = 'app.super@hitas.local';
const platformAdminPassword = 'admin123';

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

async function postJson(request: APIRequestContext, path: string, token: string | null, data: Record<string, unknown>) {
  return request.post(path, {
    headers: token ? authHeaders(token) : undefined,
    data,
  });
}

async function patchJson(request: APIRequestContext, path: string, token: string, data: Record<string, unknown>) {
  return request.patch(path, {
    headers: authHeaders(token),
    data,
  });
}

async function getJson(request: APIRequestContext, path: string, token: string) {
  const response = await request.get(path, { headers: authHeaders(token) });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

async function login(request: APIRequestContext, email: string, password: string) {
  const response = await postJson(request, '/api/auth/login', null, { email, password });
  const payload = await response.json();
  expect(response.ok(), `Login failed for ${email}: ${response.status()} ${JSON.stringify(payload)}`).toBeTruthy();
  expect(payload.token).toBeTruthy();
  return payload.token as string;
}

async function createTenantWithAdmin(
  request: APIRequestContext,
  platformToken: string,
  suffix: string,
  hospitalName: string
) {
  const code = suffix.toUpperCase();
  const createTenantResponse = await postJson(request, '/api/platform/tenants', platformToken, {
    name: hospitalName,
    code,
  });
  expect(createTenantResponse.ok()).toBeTruthy();
  const { tenant } = await createTenantResponse.json();

  const adminEmail = `${suffix.toLowerCase()}@tenant.test`;
  const adminPassword = `${suffix.toLowerCase()}-pass`;
  const createAdminResponse = await postJson(
    request,
    `/api/platform/tenants/${tenant.id}/admins`,
    platformToken,
    {
      name: `${hospitalName} Admin`,
      email: adminEmail,
      password: adminPassword,
    }
  );
  expect(createAdminResponse.ok()).toBeTruthy();
  const { admin } = await createAdminResponse.json();

  const token = await login(request, String(admin.email || adminEmail), adminPassword);
  const configResponse = await patchJson(request, '/api/hospital-config', token, {
    name: hospitalName,
    hospitalCode: code,
  });
  expect(configResponse.ok()).toBeTruthy();

  return { tenantId: tenant.id as string, token, hospitalCode: code };
}

async function createPatient(request: APIRequestContext, token: string, name: string, uhid: string) {
  const response = await postJson(request, '/api/patients', token, {
    uhid,
    name,
    age: 30,
    gender: 'F',
    phone: '9999999999',
  });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  return payload.patient;
}

test.describe('Tenant Isolation API', () => {
  test('patients, settings, and analytics stay tenant scoped', async ({ request }) => {
    const seed = Date.now().toString(36);
    const today = new Date().toISOString().slice(0, 10);
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const alpha = await createTenantWithAdmin(request, platformToken, `AL${seed}`, 'Alpha Hospital');
    const beta = await createTenantWithAdmin(request, platformToken, `BE${seed}`, 'Beta Hospital');

    const alphaPatient = await createPatient(request, alpha.token, 'Alice Alpha', `${alpha.hospitalCode}-000001`);
    const betaPatient = await createPatient(request, beta.token, 'Bob Beta', `${beta.hospitalCode}-000001`);

    const alphaLabOrder = await postJson(request, '/api/lab-orders', alpha.token, {
      patientName: alphaPatient.name,
      patientUhid: alphaPatient.uhid,
      date: today,
      testName: 'CBC',
      status: 'ordered',
    });
    const betaLabOrder = await postJson(request, '/api/lab-orders', beta.token, {
      patientName: betaPatient.name,
      patientUhid: betaPatient.uhid,
      date: today,
      testName: 'LFT',
      status: 'completed',
    });
    const alphaInvoice = await postJson(request, '/api/invoices', alpha.token, {
      patientName: alphaPatient.name,
      patientUhid: alphaPatient.uhid,
      date: today,
      items: [{ description: 'Tenant alpha service', amount: 500, qty: 1 }],
      total: 500,
      status: 'settled',
    });
    const betaInvoice = await postJson(request, '/api/invoices', beta.token, {
      patientName: betaPatient.name,
      patientUhid: betaPatient.uhid,
      date: today,
      items: [{ description: 'Tenant beta service', amount: 1500, qty: 1 }],
      total: 1500,
      status: 'settled',
    });
    const alphaAppointment = await postJson(request, '/api/appointments', alpha.token, {
      patientName: alphaPatient.name,
      patientUhid: alphaPatient.uhid,
      uhid: alphaPatient.uhid,
      patient: alphaPatient.name,
      date: today,
      time: '09:00',
      doctor: 'Dr Alpha',
      status: 'scheduled',
    });
    const betaAppointment = await postJson(request, '/api/appointments', beta.token, {
      patientName: betaPatient.name,
      patientUhid: betaPatient.uhid,
      uhid: betaPatient.uhid,
      patient: betaPatient.name,
      date: today,
      time: '10:00',
      doctor: 'Dr Beta',
      status: 'completed',
    });

    expect(alphaLabOrder.ok()).toBeTruthy();
    expect(betaLabOrder.ok()).toBeTruthy();
    expect(alphaInvoice.ok()).toBeTruthy();
    expect(betaInvoice.ok()).toBeTruthy();
    expect(alphaAppointment.ok()).toBeTruthy();
    expect(betaAppointment.ok()).toBeTruthy();

    const [alphaPatients, betaPatients, alphaConfig, betaConfig, alphaDashboard, betaDashboard] = await Promise.all([
      getJson(request, '/api/patients', alpha.token),
      getJson(request, '/api/patients', beta.token),
      getJson(request, '/api/hospital-config', alpha.token),
      getJson(request, '/api/hospital-config', beta.token),
      getJson(request, '/api/analytics/dashboard', alpha.token),
      getJson(request, '/api/analytics/dashboard', beta.token),
    ]);

    expect(alphaPatients.patients).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaPatient.id, name: 'Alice Alpha' })])
    );
    expect(alphaPatients.patients).toHaveLength(1);
    expect(betaPatients.patients).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaPatient.id, name: 'Bob Beta' })])
    );
    expect(betaPatients.patients).toHaveLength(1);
    expect(alphaConfig.hospitalConfig).toMatchObject({ name: 'Alpha Hospital', hospitalCode: alpha.hospitalCode });
    expect(betaConfig.hospitalConfig).toMatchObject({ name: 'Beta Hospital', hospitalCode: beta.hospitalCode });
    expect(alphaDashboard.totals).toMatchObject({ patients: 1, labOrders: 1, revenueToday: 500 });
    expect(betaDashboard.totals).toMatchObject({ patients: 1, labOrders: 1, revenueToday: 1500 });
  });

  test('hr writes stay isolated between tenants', async ({ request }) => {
    const seed = `${Date.now().toString(36)}hr`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const alpha = await createTenantWithAdmin(request, platformToken, `HRA${seed}`, 'HR Alpha');
    const beta = await createTenantWithAdmin(request, platformToken, `HRB${seed}`, 'HR Beta');

    const attendanceResponse = await postJson(request, '/api/attendance', alpha.token, {
      staffId: 'STAFF-ALPHA-1',
      date: '2026-04-19',
      status: 'Present',
    });
    const leaveResponse = await postJson(request, '/api/leave-requests', alpha.token, {
      staffId: 'STAFF-ALPHA-1',
      type: 'Sick Leave',
      startDate: '2026-04-20',
      endDate: '2026-04-21',
    });
    expect(attendanceResponse.ok()).toBeTruthy();
    expect(leaveResponse.ok()).toBeTruthy();

    const [alphaAttendance, betaAttendance, alphaLeave, betaLeave] = await Promise.all([
      getJson(request, '/api/attendance', alpha.token),
      getJson(request, '/api/attendance', beta.token),
      getJson(request, '/api/leave-requests', alpha.token),
      getJson(request, '/api/leave-requests', beta.token),
    ]);

    expect(alphaAttendance.attendance).toEqual(
      expect.arrayContaining([expect.objectContaining({ staffId: 'STAFF-ALPHA-1', status: 'Present' })])
    );
    expect(betaAttendance.attendance).toEqual([]);
    expect(alphaLeave.leaveRequests).toEqual(
      expect.arrayContaining([expect.objectContaining({ staffId: 'STAFF-ALPHA-1', type: 'Sick Leave' })])
    );
    expect(betaLeave.leaveRequests).toEqual([]);
  });
});
