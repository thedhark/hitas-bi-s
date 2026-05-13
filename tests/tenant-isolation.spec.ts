import fs from 'fs';
import path from 'path';
import { expect, test, type APIRequestContext } from '@playwright/test';

const platformAdminEmail = 'app.super@hitas.app';
const platformAdminPassword = 'admin123';
const apiBaseUrl = process.env.HITAS_E2E_API_BASE_URL || 'http://127.0.0.1:4100';
const tenantFilesRoot = path.join(process.cwd(), '.tmp', 'playwright-data', 'files');

function authHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    'X-Hitas-Session': token,
    Cookie: `hitas_session=${encodeURIComponent(token)}`,
    'content-type': 'application/json'
  };
}

function extractSessionToken(setCookieHeader: string | undefined) {
  const header = String(setCookieHeader || '');
  const match = header.match(/(?:^|,\s*)hitas_session=([^;,\s]+)/i);
  return match ? decodeURIComponent(match[1]) : '';
}

function apiUrl(path: string) {
  return new URL(path, apiBaseUrl).toString();
}

async function postJson(request: APIRequestContext, path: string, token: string | null, data: Record<string, unknown>) {
  return request.post(apiUrl(path), {
    headers: token ? authHeaders(token) : undefined,
    data,
  });
}

async function patchJson(request: APIRequestContext, path: string, token: string, data: Record<string, unknown>) {
  return request.patch(apiUrl(path), {
    headers: authHeaders(token),
    data,
  });
}

async function getJson(request: APIRequestContext, path: string, token: string) {
  const response = await request.get(apiUrl(path), { headers: authHeaders(token) });
  expect(response.ok()).toBeTruthy();
  return response.json();
}

async function waitForTenantStatus(
  request: APIRequestContext,
  platformToken: string,
  tenantId: string,
  expectedStatus: 'active' | 'suspended' | 'deleted'
) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const tenants = await getJson(request, '/api/platform/tenants', platformToken);
    const tenant = tenants.tenants.find((entry: any) => entry.id === tenantId);
    if (tenant?.status === expectedStatus) {
      return { tenant };
    }
    await wait(250);
  }
  throw new Error(`Tenant ${tenantId} did not reach status ${expectedStatus} in time.`);
}

async function waitForTenantLogin(
  request: APIRequestContext,
  email: string,
  password: string
) {
  let lastError = 'Tenant login did not succeed in time.';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await postJson(request, '/api/auth/login', null, { email, password });
    const payload = await response.json();
    if (response.ok()) {
      const token = extractSessionToken(response.headers()['set-cookie']);
      if (token) return token;
      lastError = 'Login succeeded without a session token.';
    } else {
      lastError = `Login failed for ${email}: ${response.status()} ${JSON.stringify(payload)}`;
    }
    await wait(250);
  }
  throw new Error(lastError);
}

async function login(request: APIRequestContext, email: string, password: string) {
  const response = await postJson(request, '/api/auth/login', null, { email, password });
  const payload = await response.json();
  expect(response.ok(), `Login failed for ${email}: ${response.status()} ${JSON.stringify(payload)}`).toBeTruthy();
  const token = extractSessionToken(response.headers()['set-cookie']);
  expect(token).toBeTruthy();
  return token;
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
  if (!createTenantResponse.ok()) {
    const payload = await createTenantResponse.json();
    throw new Error(`Tenant create failed (${createTenantResponse.status()}): ${JSON.stringify(payload)}`);
  }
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
  if (!createAdminResponse.ok()) {
    const payload = await createAdminResponse.json();
    throw new Error(`Tenant admin create failed (${createAdminResponse.status()}): ${JSON.stringify(payload)}`);
  }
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

async function createStaffMember(request: APIRequestContext, token: string, name: string, staffNo: string) {
  const response = await postJson(request, '/api/staff', token, {
    name,
    staffNo,
    role: 'Nurse',
    department: 'General Medicine',
    shift: 'morning',
    phone: '9999999999',
  });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  return payload.staff;
}

async function createDrug(request: APIRequestContext, token: string, name: string, batchNo: string) {
  const response = await postJson(request, '/api/drugs', token, {
    name,
    category: 'Tablet',
    batchNo,
    mrp: 25,
    stock: 100,
    expiryDate: '2027-12-31',
  });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  return payload.drug;
}

const sampleTextDataUrl = (label: string) =>
  `data:text/plain;base64,${Buffer.from(label, 'utf8').toString('base64')}`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test.describe('Tenant Isolation API', () => {
  test('fresh tenant branding reflects across bootstrap and restored session', async ({ request }) => {
    const seed = `${Date.now().toString(36)}brand`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const hospitalName = `Reflection Hospital ${seed.toUpperCase()}`;
    const tenant = await createTenantWithAdmin(request, platformToken, `BR${seed}`, hospitalName);
    const adminEmail = `${`br${seed}`.toLowerCase()}@tenant.test`;
    const adminPassword = `${`br${seed}`.toLowerCase()}-pass`;

    const bootstrap = await getJson(request, '/api/bootstrap', tenant.token);
    const hospitalConfig = await getJson(request, '/api/hospital-config', tenant.token);
    const restoredToken = await waitForTenantLogin(request, adminEmail, adminPassword);
    const restoredBootstrap = await getJson(request, '/api/bootstrap', restoredToken);

    expect(bootstrap.currentUser).toMatchObject({
      tenantName: hospitalName,
      tenantCode: tenant.hospitalCode,
    });
    expect(bootstrap.hospitalConfig).toMatchObject({
      name: hospitalName,
      hospitalCode: tenant.hospitalCode,
    });
    expect(hospitalConfig.hospitalConfig).toMatchObject({
      name: hospitalName,
      hospitalCode: tenant.hospitalCode,
    });
    expect(restoredBootstrap.currentUser).toMatchObject({
      tenantName: hospitalName,
      tenantCode: tenant.hospitalCode,
    });
    expect(restoredBootstrap.hospitalConfig).toMatchObject({
      name: hospitalName,
      hospitalCode: tenant.hospitalCode,
    });
  });

  test('patients, settings, and analytics stay tenant scoped', async ({ request }) => {
    const seed = Date.now().toString(36);
    const today = new Date().toISOString().slice(0, 10);
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const alpha = await createTenantWithAdmin(request, platformToken, `AL${seed}`, 'Alpha Hospital');
    const beta = await createTenantWithAdmin(request, platformToken, `BE${seed}`, 'Beta Hospital');

    const alphaPatient = await createPatient(request, alpha.token, 'Alice Alpha', `${alpha.hospitalCode}-000001`);
    const betaPatient = await createPatient(request, beta.token, 'Bob Beta', `${beta.hospitalCode}-000001`);
    const alphaStaff = await createStaffMember(request, alpha.token, 'Asha Alpha', `AS${seed}`.slice(0, 8));
    const betaStaff = await createStaffMember(request, beta.token, 'Bala Beta', `BS${seed}`.slice(0, 8));

    const alphaDocument = await postJson(request, `/api/patients/${alphaPatient.id}/documents`, alpha.token, {
      name: 'alpha-note.txt',
      category: 'other',
      sizeLabel: '11 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('alpha-note'),
    });
    const betaDocument = await postJson(request, `/api/patients/${betaPatient.id}/documents`, beta.token, {
      name: 'beta-note.txt',
      category: 'other',
      sizeLabel: '10 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('beta-note'),
    });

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
    expect(alphaDocument.ok()).toBeTruthy();
    expect(betaDocument.ok()).toBeTruthy();

    const [alphaPatients, betaPatients, alphaConfig, betaConfig, alphaDashboard, betaDashboard, alphaDocuments, betaDocuments, alphaInvoices, betaInvoices, alphaBootstrap, betaBootstrap] = await Promise.all([
      getJson(request, '/api/patients', alpha.token),
      getJson(request, '/api/patients', beta.token),
      getJson(request, '/api/hospital-config', alpha.token),
      getJson(request, '/api/hospital-config', beta.token),
      getJson(request, '/api/analytics/dashboard', alpha.token),
      getJson(request, '/api/analytics/dashboard', beta.token),
      getJson(request, `/api/patients/${alphaPatient.id}/documents`, alpha.token),
      getJson(request, `/api/patients/${betaPatient.id}/documents`, beta.token),
      getJson(request, '/api/invoices', alpha.token),
      getJson(request, '/api/invoices', beta.token),
      getJson(request, '/api/bootstrap', alpha.token),
      getJson(request, '/api/bootstrap', beta.token),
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
    expect(alphaDocuments.documents).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'alpha-note.txt' })])
    );
    expect(betaDocuments.documents).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'beta-note.txt' })])
    );
    expect(alphaDocuments.documents).toHaveLength(1);
    expect(betaDocuments.documents).toHaveLength(1);
    expect(alphaInvoices.invoices).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientName: 'Alice Alpha', total: 500 })])
    );
    expect(betaInvoices.invoices).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientName: 'Bob Beta', total: 1500 })])
    );
    expect(alphaInvoices.invoices).toHaveLength(1);
    expect(betaInvoices.invoices).toHaveLength(1);
    expect(alphaBootstrap.patients).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaPatient.id, name: 'Alice Alpha' })])
    );
    expect(betaBootstrap.patients).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaPatient.id, name: 'Bob Beta' })])
    );
    expect(alphaBootstrap.staff).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaStaff.id, name: 'Asha Alpha' })])
    );
    expect(betaBootstrap.staff).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaStaff.id, name: 'Bala Beta' })])
    );
    expect(alphaBootstrap.invoices).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientName: 'Alice Alpha', total: 500 })])
    );
    expect(betaBootstrap.invoices).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientName: 'Bob Beta', total: 1500 })])
    );
    expect(alphaBootstrap.patients).toHaveLength(1);
    expect(betaBootstrap.patients).toHaveLength(1);
    expect(alphaBootstrap.staff).toHaveLength(1);
    expect(betaBootstrap.staff).toHaveLength(1);
    expect(alphaBootstrap.invoices).toHaveLength(1);
    expect(betaBootstrap.invoices).toHaveLength(1);
  });

  test('hr writes stay isolated between tenants', async ({ request }) => {
    const seed = `${Date.now().toString(36)}hr`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const alpha = await createTenantWithAdmin(request, platformToken, `HRA${seed}`, 'HR Alpha');
    const beta = await createTenantWithAdmin(request, platformToken, `HRB${seed}`, 'HR Beta');
    const alphaStaff = await createStaffMember(request, alpha.token, 'Anita Alpha', `AL${seed}`.slice(0, 8));
    const betaStaff = await createStaffMember(request, beta.token, 'Bharat Beta', `BE${seed}`.slice(0, 8));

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
    const alphaStaffDocument = await postJson(request, `/api/staff/${alphaStaff.id}/documents`, alpha.token, {
      name: 'alpha-id.txt',
      category: 'identity',
      sizeLabel: '8 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('alpha-id'),
    });
    const betaStaffDocument = await postJson(request, `/api/staff/${betaStaff.id}/documents`, beta.token, {
      name: 'beta-id.txt',
      category: 'identity',
      sizeLabel: '7 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('beta-id'),
    });
    const alphaStaffAvatar = await postJson(request, `/api/staff/${alphaStaff.id}/avatar`, alpha.token, {
      avatar: sampleTextDataUrl('alpha-avatar'),
      mimeType: 'text/plain',
    });
    const betaStaffAvatar = await postJson(request, `/api/staff/${betaStaff.id}/avatar`, beta.token, {
      avatar: sampleTextDataUrl('beta-avatar'),
      mimeType: 'text/plain',
    });
    expect(attendanceResponse.ok()).toBeTruthy();
    expect(leaveResponse.ok()).toBeTruthy();
    expect(alphaStaffDocument.ok()).toBeTruthy();
    expect(betaStaffDocument.ok()).toBeTruthy();
    expect(alphaStaffAvatar.ok()).toBeTruthy();
    expect(betaStaffAvatar.ok()).toBeTruthy();

    const [alphaAttendance, betaAttendance, alphaLeave, betaLeave, alphaStaffDocuments, betaStaffDocuments, alphaStaffList, betaStaffList] = await Promise.all([
      getJson(request, '/api/attendance', alpha.token),
      getJson(request, '/api/attendance', beta.token),
      getJson(request, '/api/leave-requests', alpha.token),
      getJson(request, '/api/leave-requests', beta.token),
      getJson(request, '/api/staff-documents', alpha.token),
      getJson(request, '/api/staff-documents', beta.token),
      getJson(request, '/api/staff', alpha.token),
      getJson(request, '/api/staff', beta.token),
    ]);

    expect(alphaAttendance.attendance).toEqual(
      expect.arrayContaining([expect.objectContaining({ staffId: 'STAFF-ALPHA-1', status: 'Present' })])
    );
    expect(betaAttendance.attendance).toEqual([]);
    expect(alphaLeave.leaveRequests).toEqual(
      expect.arrayContaining([expect.objectContaining({ staffId: 'STAFF-ALPHA-1', type: 'Sick Leave' })])
    );
    expect(betaLeave.leaveRequests).toEqual([]);
    expect(alphaStaffDocuments.staffDocuments[alphaStaff.id]).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'alpha-id.txt' })])
    );
    expect(betaStaffDocuments.staffDocuments[betaStaff.id]).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'beta-id.txt' })])
    );
    expect(alphaStaffDocuments.staffDocuments[betaStaff.id]).toBeUndefined();
    expect(betaStaffDocuments.staffDocuments[alphaStaff.id]).toBeUndefined();
    expect(alphaStaffList.staff).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaStaff.id, avatar: expect.stringContaining(`/api/staff/${alphaStaff.id}/avatar/content`) })])
    );
    expect(betaStaffList.staff).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaStaff.id, avatar: expect.stringContaining(`/api/staff/${betaStaff.id}/avatar/content`) })])
    );
  });

  test('deleted tenant loses access and stored files are removed', async ({ request }) => {
    const seed = `${Date.now().toString(36)}del`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const tenant = await createTenantWithAdmin(request, platformToken, `DL${seed}`, 'Delete Me Hospital');
    const patient = await createPatient(request, tenant.token, 'Delete Patient', `${tenant.hospitalCode}-000001`);
    const staff = await createStaffMember(request, tenant.token, 'Delete Staff', `DL${seed}`.slice(0, 8));

    const patientDocument = await postJson(request, `/api/patients/${patient.id}/documents`, tenant.token, {
      name: 'delete-note.txt',
      category: 'other',
      sizeLabel: '11 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('delete-note'),
    });
    const staffAvatar = await postJson(request, `/api/staff/${staff.id}/avatar`, tenant.token, {
      avatar: sampleTextDataUrl('delete-avatar'),
      mimeType: 'text/plain',
    });
    expect(patientDocument.ok()).toBeTruthy();
    expect(staffAvatar.ok()).toBeTruthy();

    const tenantDir = path.join(tenantFilesRoot, tenant.tenantId);
    expect(fs.existsSync(tenantDir)).toBeTruthy();

    const deleteResponse = await request.delete(apiUrl(`/api/platform/tenants/${tenant.tenantId}`), {
      headers: authHeaders(platformToken),
    });
    expect(deleteResponse.ok()).toBeTruthy();

    const deletedTenantPayload = await deleteResponse.json();
    expect(deletedTenantPayload.tenant.status).toBe('deleted');
    expect(fs.existsSync(tenantDir)).toBeFalsy();

    let staleSessionResponse = await request.get(apiUrl('/api/bootstrap'), {
      headers: authHeaders(tenant.token),
    });
    for (let attempt = 0; attempt < 8 && ![401, 403].includes(staleSessionResponse.status()); attempt += 1) {
      await wait(250);
      staleSessionResponse = await request.get(apiUrl('/api/bootstrap'), {
        headers: authHeaders(tenant.token),
      });
    }
    expect([401, 403]).toContain(staleSessionResponse.status());
    await expect(staleSessionResponse.json()).resolves.toMatchObject({
      message: staleSessionResponse.status() === 403 ? 'This tenant has been deleted.' : 'Authentication is required for this action.'
    });

    let reloginBlocked = false;
    for (let attempt = 0; attempt < 5 && !reloginBlocked; attempt += 1) {
      const reloginResponse = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: `dl${seed}@tenant.test`,
          password: `dl${seed}-pass`,
        }),
      });
      if (reloginResponse.status === 200) {
        const reloginToken = extractSessionToken(reloginResponse.headers.get('set-cookie') || undefined);
        const blockedBootstrap = await request.get(apiUrl('/api/bootstrap'), {
          headers: authHeaders(reloginToken),
        });
        reloginBlocked = [401, 403].includes(blockedBootstrap.status());
      } else {
        reloginBlocked = [401, 403].includes(reloginResponse.status);
      }
      if (!reloginBlocked) {
        await wait(250);
      }
    }
    expect(reloginBlocked).toBeTruthy();
  });

  test('suspended tenant is blocked and reactivated tenant regains access', async ({ request }) => {
    const seed = `${Date.now().toString(36)}sus`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const tenant = await createTenantWithAdmin(request, platformToken, `SU${seed}`, 'Suspend Me Hospital');
    const patient = await createPatient(request, tenant.token, 'Suspend Patient', `${tenant.hospitalCode}-000001`);

    const tenantDir = path.join(tenantFilesRoot, tenant.tenantId);
    const patientDocument = await postJson(request, `/api/patients/${patient.id}/documents`, tenant.token, {
      name: 'suspend-note.txt',
      category: 'other',
      sizeLabel: '12 B',
      mimeType: 'text/plain',
      fileDataUrl: sampleTextDataUrl('suspend-note'),
    });
    expect(patientDocument.ok()).toBeTruthy();
    expect(fs.existsSync(tenantDir)).toBeTruthy();

    const suspendResponse = await patchJson(request, `/api/platform/tenants/${tenant.tenantId}`, platformToken, {
      status: 'suspended',
    });
    expect(suspendResponse.ok()).toBeTruthy();
    const suspendedPayload = await suspendResponse.json();
    expect(suspendedPayload.tenant.status).toBe('suspended');
    expect(fs.existsSync(tenantDir)).toBeTruthy();

    let suspendedBlocked = false;
    for (let attempt = 0; attempt < 5 && !suspendedBlocked; attempt += 1) {
      const suspendedRelogin = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: `su${seed}@tenant.test`,
          password: `su${seed}-pass`,
        }),
      });
      if (suspendedRelogin.status === 200) {
        const suspendedToken = extractSessionToken(suspendedRelogin.headers.get('set-cookie') || undefined);
        const blockedBootstrap = await request.get(apiUrl('/api/bootstrap'), {
          headers: authHeaders(suspendedToken),
        });
        suspendedBlocked = [401, 403].includes(blockedBootstrap.status());
      } else {
        suspendedBlocked = [401, 403].includes(suspendedRelogin.status);
      }
      if (!suspendedBlocked) {
        await wait(250);
      }
    }
    expect(suspendedBlocked).toBeTruthy();

    const reactivateResponse = await patchJson(request, `/api/platform/tenants/${tenant.tenantId}`, platformToken, {
      status: 'active',
    });
    expect(reactivateResponse.ok()).toBeTruthy();
    const reactivatedPayload = await reactivateResponse.json();
    expect(reactivatedPayload.tenant.status).toBe('active');
    expect(fs.existsSync(tenantDir)).toBeTruthy();

    const reactivatedToken = await waitForTenantLogin(request, `su${seed}@tenant.test`, `su${seed}-pass`);
    const restoredBootstrap = await getJson(request, '/api/bootstrap', reactivatedToken);
    expect(restoredBootstrap.patients).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: patient.id, name: 'Suspend Patient' })])
    );
  });

  test('platform tenant and user status reporting stays correct through lifecycle changes', async ({ request }) => {
    const seed = `${Date.now().toString(36)}plt`;
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const tenant = await createTenantWithAdmin(request, platformToken, `PL${seed}`, 'Platform Lifecycle Hospital');
    await createPatient(request, tenant.token, 'Lifecycle Patient', `${tenant.hospitalCode}-000001`);

    const initialTenants = await getJson(request, '/api/platform/tenants', platformToken);
    const initialTenant = initialTenants.tenants.find((entry: any) => entry.id === tenant.tenantId);
    expect(initialTenant).toMatchObject({ status: 'active' });
    expect(initialTenant.usage).toMatchObject({ users: 1, patients: 1 });
    expect(initialTenant.adminUsers).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: 'active' })])
    );

    const suspendResponse = await patchJson(request, `/api/platform/tenants/${tenant.tenantId}`, platformToken, {
      status: 'suspended',
    });
    expect(suspendResponse.ok()).toBeTruthy();

    const { tenant: suspendedTenant } = await waitForTenantStatus(
      request,
      platformToken,
      tenant.tenantId,
      'suspended'
    );
    expect(suspendedTenant).toMatchObject({ status: 'suspended' });
    expect(suspendedTenant.usage).toMatchObject({ patients: 1 });

    const reactivateResponse = await patchJson(request, `/api/platform/tenants/${tenant.tenantId}`, platformToken, {
      status: 'active',
    });
    expect(reactivateResponse.ok()).toBeTruthy();

    const { tenant: reactivatedTenant } = await waitForTenantStatus(
      request,
      platformToken,
      tenant.tenantId,
      'active'
    );
    expect(reactivatedTenant).toMatchObject({ status: 'active' });
    expect(reactivatedTenant.usage).toMatchObject({ patients: 1 });

    const deleteResponse = await request.delete(apiUrl(`/api/platform/tenants/${tenant.tenantId}`), {
      headers: authHeaders(platformToken),
    });
    expect(deleteResponse.ok()).toBeTruthy();

    const { tenant: deletedTenant } = await waitForTenantStatus(
      request,
      platformToken,
      tenant.tenantId,
      'deleted'
    );
    expect(deletedTenant).toMatchObject({ status: 'deleted' });
    expect(deletedTenant.usage).toMatchObject({ users: 0, patients: 0, invoices: 0 });
    expect(deletedTenant.adminUsers).toEqual(
      expect.arrayContaining([expect.objectContaining({ status: 'archived' })])
    );
  });

  test('labs pharmacy and surgeries workflows stay tenant scoped', async ({ request }) => {
    const seed = `${Date.now().toString(36)}ops`;
    const today = new Date().toISOString().slice(0, 10);
    const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
    const alpha = await createTenantWithAdmin(request, platformToken, `OA${seed}`, 'Ops Alpha');
    const beta = await createTenantWithAdmin(request, platformToken, `OB${seed}`, 'Ops Beta');

    const alphaPatient = await createPatient(request, alpha.token, 'Ops Alpha Patient', `${alpha.hospitalCode}-000001`);
    const betaPatient = await createPatient(request, beta.token, 'Ops Beta Patient', `${beta.hospitalCode}-000001`);
    const alphaDrug = await createDrug(request, alpha.token, 'Alpha Drug', `ALPHA-${seed}`.toUpperCase().slice(0, 16));
    const betaDrug = await createDrug(request, beta.token, 'Beta Drug', `BETA-${seed}`.toUpperCase().slice(0, 16));

    const alphaLabOrder = await postJson(request, '/api/lab-orders', alpha.token, {
      patientName: alphaPatient.name,
      patientUhid: alphaPatient.uhid,
      date: today,
      testName: 'Alpha Panel',
      status: 'ordered',
    });
    const betaLabOrder = await postJson(request, '/api/lab-orders', beta.token, {
      patientName: betaPatient.name,
      patientUhid: betaPatient.uhid,
      date: today,
      testName: 'Beta Panel',
      status: 'ordered',
    });
    const alphaPharmacyOrder = await postJson(request, '/api/pharmacy-orders', alpha.token, {
      patientUhid: alphaPatient.uhid,
      patientName: alphaPatient.name,
      date: today,
      items: [{ drugId: alphaDrug.id, name: alphaDrug.name, qty: 2, price: 25 }],
      totalAmount: 50,
      status: 'pending',
      billingStatus: 'unbilled',
    });
    const betaPharmacyOrder = await postJson(request, '/api/pharmacy-orders', beta.token, {
      patientUhid: betaPatient.uhid,
      patientName: betaPatient.name,
      date: today,
      items: [{ drugId: betaDrug.id, name: betaDrug.name, qty: 3, price: 25 }],
      totalAmount: 75,
      status: 'pending',
      billingStatus: 'unbilled',
    });
    const alphaSurgery = await postJson(request, '/api/surgeries', alpha.token, {
      patientUhid: alphaPatient.uhid,
      patientName: alphaPatient.name,
      procedure: 'Alpha Procedure',
      surgeon: 'Dr Alpha Surgeon',
      date: today,
      startTime: '09:30',
      status: 'Scheduled',
      estimatedCost: 10000,
    });
    const betaSurgery = await postJson(request, '/api/surgeries', beta.token, {
      patientUhid: betaPatient.uhid,
      patientName: betaPatient.name,
      procedure: 'Beta Procedure',
      surgeon: 'Dr Beta Surgeon',
      date: today,
      startTime: '10:30',
      status: 'Scheduled',
      estimatedCost: 12000,
    });

    expect(alphaLabOrder.ok()).toBeTruthy();
    expect(betaLabOrder.ok()).toBeTruthy();
    expect(alphaPharmacyOrder.ok()).toBeTruthy();
    expect(betaPharmacyOrder.ok()).toBeTruthy();
    expect(alphaSurgery.ok()).toBeTruthy();
    expect(betaSurgery.ok()).toBeTruthy();

    const [alphaDrugs, betaDrugs, alphaLabs, betaLabs, alphaPharmacy, betaPharmacy, alphaSurgeries, betaSurgeries, alphaBootstrap, betaBootstrap] = await Promise.all([
      getJson(request, '/api/drugs', alpha.token),
      getJson(request, '/api/drugs', beta.token),
      getJson(request, '/api/lab-orders', alpha.token),
      getJson(request, '/api/lab-orders', beta.token),
      getJson(request, '/api/pharmacy-orders', alpha.token),
      getJson(request, '/api/pharmacy-orders', beta.token),
      getJson(request, '/api/surgeries', alpha.token),
      getJson(request, '/api/surgeries', beta.token),
      getJson(request, '/api/bootstrap', alpha.token),
      getJson(request, '/api/bootstrap', beta.token),
    ]);

    expect(alphaDrugs.drugs).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaDrug.id, name: 'Alpha Drug' })])
    );
    expect(betaDrugs.drugs).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaDrug.id, name: 'Beta Drug' })])
    );
    expect(alphaLabs.labOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, testName: 'Alpha Panel' })])
    );
    expect(betaLabs.labOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, testName: 'Beta Panel' })])
    );
    expect(alphaPharmacy.pharmacyOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, totalAmount: 50 })])
    );
    expect(betaPharmacy.pharmacyOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, totalAmount: 75 })])
    );
    expect(alphaSurgeries.surgeries).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, procedure: 'Alpha Procedure' })])
    );
    expect(betaSurgeries.surgeries).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, procedure: 'Beta Procedure' })])
    );

    expect(alphaBootstrap.drugs).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: alphaDrug.id, name: 'Alpha Drug' })])
    );
    expect(betaBootstrap.drugs).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: betaDrug.id, name: 'Beta Drug' })])
    );
    expect(alphaBootstrap.labOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, testName: 'Alpha Panel' })])
    );
    expect(betaBootstrap.labOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, testName: 'Beta Panel' })])
    );
    expect(alphaBootstrap.pharmacyOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, totalAmount: 50 })])
    );
    expect(betaBootstrap.pharmacyOrders).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, totalAmount: 75 })])
    );
    expect(alphaBootstrap.surgeries).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: alphaPatient.uhid, procedure: 'Alpha Procedure' })])
    );
    expect(betaBootstrap.surgeries).toEqual(
      expect.arrayContaining([expect.objectContaining({ patientUhid: betaPatient.uhid, procedure: 'Beta Procedure' })])
    );
  });
});
