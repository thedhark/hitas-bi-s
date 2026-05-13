import { describe, expect, it, vi } from 'vitest';
import {
  TENANT_SCOPED_COLLECTIONS,
  TENANT_SINGLETON_KEYS,
} from './tenant-scope';

async function loadDb() {
  const mod = await import('./db.js');
  return (mod.default ?? mod) as any;
}

describe('backend/db tenant scoping', () => {
  it('keeps the shared tenant-scoped module contract in one place', () => {
    expect(TENANT_SCOPED_COLLECTIONS.has('departments')).toBe(true);
    expect(TENANT_SCOPED_COLLECTIONS.has('tariffMaster')).toBe(true);
    expect(TENANT_SCOPED_COLLECTIONS.has('surgeryTemplates')).toBe(true);
    expect(TENANT_SCOPED_COLLECTIONS.has('labTemplates')).toBe(true);
    expect(TENANT_SCOPED_COLLECTIONS.has('patients')).toBe(true);
    expect(TENANT_SCOPED_COLLECTIONS.has('invoices')).toBe(true);

    expect(TENANT_SINGLETON_KEYS.has('hospitalConfig')).toBe(true);
    expect(TENANT_SINGLETON_KEYS.has('globalPermissions')).toBe(true);
    expect(TENANT_SINGLETON_KEYS.has('staffDocuments')).toBe(true);
    expect(TENANT_SINGLETON_KEYS.has('salaryStructures')).toBe(true);
  });

  it('filters tenant-scoped record collections by tenant_id in Postgres', async () => {
    const queryMock = vi.fn().mockResolvedValueOnce({ rows: [{ payload: { id: 'DEPT-1' } }] });
    const db = await loadDb();
    db.__setPoolForTests({ query: queryMock });

    await db.listRecords('departments', 'TENANT-ALPHA');

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('where collection = $1 and tenant_id = $2'),
      ['departments', 'TENANT-ALPHA']
    );
  });

  it('keeps global record collections in the GLOBAL scope', async () => {
    const queryMock = vi.fn().mockResolvedValueOnce({ rows: [{ payload: { id: 'TENANT-1' } }] });
    const db = await loadDb();
    db.__setPoolForTests({ query: queryMock });

    await db.listRecords('platformTenants', 'TENANT-ALPHA');

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('where collection = $1 and tenant_id = $2'),
      ['platformTenants', 'GLOBAL']
    );
  });

  it('reads tenant singletons from scoped rows and falls back to legacy prefixed keys', async () => {
    const queryMock = vi.fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ payload: { name: 'Alpha Hospital' } }] });
    const db = await loadDb();
    db.__setPoolForTests({ query: queryMock });

    const config = await db.getSingleton('hospitalConfig', 'TENANT-ALPHA');

    expect(config).toEqual({ name: 'Alpha Hospital' });
    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      'select payload from app_singletons where tenant_id = $1 and key = $2',
      ['TENANT-ALPHA', 'hospitalConfig']
    );
    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      'select payload from app_singletons where key = $1',
      ['TENANT-ALPHA:hospitalConfig']
    );
  });

  it('writes tenant singletons with explicit tenant_id rows', async () => {
    const value = { favorites: ['SURG-1'] };
    const queryMock = vi.fn().mockResolvedValueOnce({ rows: [{ payload: value }] });
    const db = await loadDb();
    db.__setPoolForTests({ query: queryMock });

    await db.setSingleton('surgeryTemplateMeta', value, 'TENANT-BETA');

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('insert into app_singletons (tenant_id, key, payload)'),
      ['TENANT-BETA', 'surgeryTemplateMeta', JSON.stringify(value)]
    );
  });

  it('reopens linked unbilled charges when deleting an invoice', async () => {
    const invoice = {
      id: 'INV-100',
      patientUhid: 'UHID-1',
      items: [
        { id: 'INV-100-1', description: 'Consultation', amount: 500, sourceId: 'SRC-100', sourceType: 'consultation' }
      ]
    };
    const reopenedCharge = { id: 'CHG-100', sourceId: 'SRC-100', status: 'pending' };
    const clientQueryMock = vi.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [{ payload: invoice }] })
      .mockResolvedValueOnce({ rows: [{ payload: reopenedCharge }] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [{ payload: invoice }] })
      .mockResolvedValueOnce({});
    const connectMock = vi.fn().mockResolvedValue({
      query: clientQueryMock,
      release: vi.fn()
    });
    const db = await loadDb();
    db.__setPoolForTests({ connect: connectMock });

    const result = await db.deleteInvoice('INV-100', 'TENANT-DEL');

    expect(result).toEqual({
      invoice,
      reopenedChargeIds: ['CHG-100']
    });
    expect(clientQueryMock).toHaveBeenNthCalledWith(2, 'select payload from invoices where tenant_id = $1 and id = $2', ['TENANT-DEL', 'INV-100']);
    expect(clientQueryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('update unbilled_charges'),
      ['TENANT-DEL', ['SRC-100']]
    );
    expect(clientQueryMock).toHaveBeenNthCalledWith(4, 'delete from invoice_items where tenant_id = $1 and invoice_id = $2', ['TENANT-DEL', 'INV-100']);
    expect(clientQueryMock).toHaveBeenNthCalledWith(5, 'delete from invoices where tenant_id = $1 and id = $2 returning payload', ['TENANT-DEL', 'INV-100']);
  });
});
