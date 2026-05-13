function normalizeSequenceValue(value) {
  return String(value || '').trim().toUpperCase();
}

function parseEtSequence(value) {
  const normalized = normalizeSequenceValue(value).replace(/[^A-Z0-9]/g, '');
  const match = normalized.match(/^ET0*(\d+)$/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function nextEtSequenceFromValues(values = []) {
  const matchingSequences = values
    .map((value) => parseEtSequence(value))
    .filter((value) => value !== null);
  return (matchingSequences.length ? Math.max(...matchingSequences) : 0) + 1;
}

function nextStaffNoFromValues(values = []) {
  return `ET${nextEtSequenceFromValues(values)}`;
}

function nextStaffNoFromRecords(records = []) {
  return nextStaffNoFromValues(records.map((record) => record && record.staffNo ? record.staffNo : ''));
}

function resolveCreatedStaffNo(requestedStaffNo, existingStaff = []) {
  const normalizedRequested = normalizeSequenceValue(requestedStaffNo);
  const existingValues = existingStaff.map((record) => normalizeSequenceValue(record && record.staffNo ? record.staffNo : '')).filter(Boolean);
  const hasDuplicate = normalizedRequested && existingValues.includes(normalizedRequested);

  if (!normalizedRequested || (hasDuplicate && parseEtSequence(normalizedRequested) !== null)) {
    return nextStaffNoFromValues(existingValues);
  }

  return normalizedRequested;
}

module.exports = {
  nextEtSequenceFromValues,
  nextStaffNoFromValues,
  nextStaffNoFromRecords,
  parseEtSequence,
  resolveCreatedStaffNo,
};
