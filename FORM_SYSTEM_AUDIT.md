# Form & Print Flow Audit (Centralized UX)

## 1) Modal/Form System Baseline

Current centralized behavior now enforced in `src/components/ui/Modal.tsx`:
- Background page scroll is locked while a modal is open.
- Modal body scrolls internally (hidden scrollbar style), so users stay in the form context.
- Size tiers are predictable:
  - `sm` = compact quick forms (e.g., Add Bed/Ward)
  - `md` = medium config forms
  - `lg` = primary data-entry forms
  - `full` = billing/POS and full workflows only

## 2) Modal Inventory (Key Clinical/Billing Areas)

- Patients: profile, direct prescription, register/edit, discharge summary
- Appointments: slot manager, booking
- Bed Management: add ward, add bed
- Surgeries: schedule surgery, post-op medication
- Labs: calendar action, workflow action, quality action, result share, create order, add test
- Pharmacy: add/edit drug, dispense drugs, medicine details
- Billing: settlement, inpatient detail, transfer, create bill, POS
- Admin/Settings/Assets/CRM: multiple smaller governance forms

## 3) Input -> Output (Printable) Mapping

### Billing / GST invoice
- Inputs: invoice form + line items + tax/recipient fields
- Output: `PrintableInvoice`
- Observed mapping:
  - `invoiceId`, `patient`, `uhid`, date, line items, totals, tax fields are mapped
  - GST page maps recipient address/GST/place of supply/reverse charge
- Gap to watch:
  - In non-GST billing print flow, some meta fields are still hardcoded placeholders (e.g., billed/settled by in one flow)

### Pharmacy receipt
- Inputs: dispense form (patient, selected drugs, qty, pharmacist)
- Output: `PrintablePharmacyReceipt`
- Observed mapping:
  - item list, subtotal, discount, CGST/SGST, total, patient/pharmacist metadata mapped

### Discharge summary
- Inputs: discharge modal (diagnosis, condition, dates, treatment, meds, follow-up)
- Output: `PrintableDischargeSummary`
- Observed mapping:
  - core clinical discharge fields mapped correctly

### Prescription
- Current state:
  - no dedicated prescription print component is present in the source tree
- Gap to watch:
  - prescription workflows submit to pharmacy, but no one-click printable prescription output is currently wired

## 4) Primary Parameter Quality Checklist (for all form work)

Use this checklist before adding/updating any form:
- Identity: patient/staff reference (UHID/ID), date/time, responsible user
- Clinical/Business minimums: required domain fields validated client-side
- Workflow state: draft/pending/confirmed/completed where relevant
- Financial integrity: subtotal/tax/discount/total derived consistently
- Auditability: creator/updater and timestamps preserved where available
- Printability: all mandatory legal/clinical display fields have source mapping
- UX safety: no background scroll during modal interaction

## 5) Immediate Next Improvements (recommended)

1. Add and wire a dedicated printable prescription component into active prescription flow(s) for one-click print parity.
2. Replace any hardcoded invoice print metadata with actual transaction/operator values.
3. Add one shared `required field schema` per major form (patients, appointments, labs, surgeries, pharmacy, billing) to keep validation centralized.
