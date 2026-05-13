import { describe, expect, it } from 'vitest';

const {
  nextStaffNoFromRecords,
  resolveCreatedStaffNo,
} = require('./id-sequences.js');

describe('backend staff ET sequence generation', () => {
  it('ignores opaque record ids and advances from the highest stored ET staff number', () => {
    const next = nextStaffNoFromRecords([
      { id: 'SR-ST-ABC123', staffNo: '' },
      { id: 'SR-ST-XYZ999', staffNo: 'ET1' },
      { id: 'SR-ST-PQR456', staffNo: 'et09' },
      { id: 'SR-ST-NOMATCH' },
    ]);

    expect(next).toBe('ET10');
  });

  it('promotes a stale generated ET value instead of reusing the duplicate on create', () => {
    const resolved = resolveCreatedStaffNo('ET1', [
      { id: 'SR-ST-AAA111', staffNo: 'ET1' },
      { id: 'SR-ST-BBB222', staffNo: '' },
    ]);

    expect(resolved).toBe('ET2');
  });
});
