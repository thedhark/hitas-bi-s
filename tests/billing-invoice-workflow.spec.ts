import { expect, test, type APIRequestContext } from '@playwright/test';

const platformAdminEmail = 'app.super@hitas.app';
const platformAdminPassword = 'admin123';
const apiBaseUrl = process.env.HITAS_E2E_API_BASE_URL || 'http://127.0.0.1:4100';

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

  const token = await login(request, adminEmail, adminPassword);
  const configResponse = await patchJson(request, '/api/hospital-config', token, {
    name: hospitalName,
    hospitalCode: code,
  });
  expect(configResponse.ok()).toBeTruthy();

  return { token, hospitalCode: code };
}

test('deleting an invoice reopens linked settled charges for rebilling', async ({ request }) => {
  const seed = `${Date.now().toString(36)}bill`;
  const today = new Date().toISOString().slice(0, 10);
  const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
  const tenant = await createTenantWithAdmin(request, platformToken, `BI${seed}`, 'Billing Workflow Hospital');

  const patientResponse = await postJson(request, '/api/patients', tenant.token, {
    uhid: `${tenant.hospitalCode}-000001`,
    name: 'Billing Workflow Patient',
    age: 34,
    gender: 'F',
    phone: '9999999999',
  });
  expect(patientResponse.ok()).toBeTruthy();
  const { patient } = await patientResponse.json();

  const chargeResponse = await postJson(request, '/api/unbilled-charges', tenant.token, {
    patientUhid: patient.uhid,
    date: today,
    description: 'Invoice workflow consultation',
    amount: 1200,
    sourceType: 'consultation',
    sourceId: `SRC-${seed}`.toUpperCase(),
    status: 'settled',
  });
  expect(chargeResponse.ok()).toBeTruthy();
  const { charge } = await chargeResponse.json();

  const invoiceId = `INV-${seed}`.toUpperCase();
  const invoiceResponse = await postJson(request, '/api/invoices', tenant.token, {
    id: invoiceId,
    patientUhid: patient.uhid,
    date: today,
    items: [{
      id: `${invoiceId}-ITEM-1`,
      description: 'Invoice workflow consultation',
      qty: 1,
      rate: 1200,
      amount: 1200,
      sourceType: 'consultation',
      sourceId: charge.sourceId,
    }],
    subtotal: 1200,
    tax: 0,
    discount: 0,
    total: 1200,
    status: 'settled',
    paymentMethod: 'Cash',
    billedBy: 'Billing Admin',
  });
  expect(invoiceResponse.ok()).toBeTruthy();

  const deleteResponse = await request.delete(apiUrl(`/api/invoices/${encodeURIComponent(invoiceId)}`), {
    headers: authHeaders(tenant.token),
  });
  expect(deleteResponse.ok()).toBeTruthy();
  const deletePayload = await deleteResponse.json();

  expect(deletePayload.invoice).toMatchObject({ id: invoiceId });
  expect(deletePayload.reopenedChargeIds).toContain(charge.id);

  const chargesResponse = await request.get(apiUrl('/api/unbilled-charges'), {
    headers: authHeaders(tenant.token),
  });
  expect(chargesResponse.ok()).toBeTruthy();
  const chargesPayload = await chargesResponse.json();
  expect(chargesPayload.unbilledCharges).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: charge.id,
        sourceId: charge.sourceId,
        status: 'pending',
      })
    ])
  );

  const invoicesResponse = await request.get(apiUrl('/api/invoices'), {
    headers: authHeaders(tenant.token),
  });
  expect(invoicesResponse.ok()).toBeTruthy();
  const invoicesPayload = await invoicesResponse.json();
  expect(invoicesPayload.invoices.find((invoice: any) => invoice.id === invoiceId)).toBeFalsy();
});

test('creating an invoice settles linked pending charges', async ({ request }) => {
  const seed = `${Date.now().toString(36)}settle`;
  const today = new Date().toISOString().slice(0, 10);
  const platformToken = await login(request, platformAdminEmail, platformAdminPassword);
  const tenant = await createTenantWithAdmin(request, platformToken, `BS${seed}`, 'Billing Settle Hospital');

  const patientResponse = await postJson(request, '/api/patients', tenant.token, {
    uhid: `${tenant.hospitalCode}-000001`,
    name: 'Billing Settle Patient',
    age: 31,
    gender: 'M',
    phone: '8888888888',
  });
  expect(patientResponse.ok()).toBeTruthy();
  const { patient } = await patientResponse.json();

  const sourceId = `SRC-${seed}`.toUpperCase();
  const chargeResponse = await postJson(request, '/api/unbilled-charges', tenant.token, {
    patientUhid: patient.uhid,
    date: today,
    description: 'Pharmacy dispense charge',
    amount: 450,
    sourceType: 'pharmacy',
    sourceId,
    status: 'pending',
  });
  expect(chargeResponse.ok()).toBeTruthy();
  const { charge } = await chargeResponse.json();

  const invoiceId = `INV-${seed}`.toUpperCase();
  const invoiceResponse = await postJson(request, '/api/invoices', tenant.token, {
    id: invoiceId,
    patientUhid: patient.uhid,
    date: today,
    items: [{
      id: `${invoiceId}-ITEM-1`,
      description: 'Pharmacy dispense charge',
      qty: 1,
      rate: 450,
      amount: 450,
      sourceType: 'pharmacy',
      sourceId,
    }],
    subtotal: 450,
    tax: 0,
    discount: 0,
    total: 450,
    status: 'settled',
    paymentMethod: 'Cash',
    billedBy: 'Billing Admin',
  });
  expect(invoiceResponse.ok()).toBeTruthy();
  const invoicePayload = await invoiceResponse.json();
  expect(invoicePayload.settledChargeIds).toContain(charge.id);

  const chargesResponse = await request.get(apiUrl('/api/unbilled-charges'), {
    headers: authHeaders(tenant.token),
  });
  expect(chargesResponse.ok()).toBeTruthy();
  const chargesPayload = await chargesResponse.json();
  expect(chargesPayload.unbilledCharges).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: charge.id,
        sourceId,
        status: 'settled',
      })
    ])
  );
});
