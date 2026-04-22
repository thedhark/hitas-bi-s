# BI Hitas UI/UX Completion Checklist (Frontend First)

Use this as the single source of truth before backend integration.

## 1) UI Freeze Definition

- [ ] All routes render without placeholder gaps or broken interactions.
- [ ] Every page has complete `loading`, `empty`, `error`, and `success` states.
- [ ] Mobile, tablet, and desktop layouts are usable and readable.
- [ ] Role-based visibility and navigation behavior are finalized.
- [ ] All critical user flows can be completed end-to-end using mock/in-memory data.
- [ ] No visual regressions in common components (`Button`, `Input`, `Modal`, `TableToolbar`, `Pagination`, `Toast`).
- [ ] Typography, spacing, color tokens, and card/table styles are consistent.

## 2) Priority Flows To Complete First

## P0 (Must Be Perfect Before Backend)

- [ ] Login -> role-based redirect.
- [ ] Patient list -> patient profile.
- [ ] Appointment create/edit/status flow.
- [ ] Billing generation + invoice/print flow.
- [ ] Pharmacy dispense + receipt flow.
- [ ] Labs request/result entry flow.

## P1 (Next)

- [ ] Bed assignment and patient-bed dashboard flow.
- [ ] Surgery scheduling + template usage flow.
- [ ] HR staff overview -> profile flow.
- [ ] Admin settings + permissions + layout config flow.

## P2 (After P0/P1)

- [ ] Assets registry workflow.
- [ ] Audit log exploration/filtering.
- [ ] Intelligence/reporting drill-downs.
- [ ] CRM/training workspace journeys.

## 3) Route Coverage Checklist

Mark each route as `Ready` only if all acceptance checks in section 4 pass.

- [ ] `/login`
- [ ] `/workspace`
- [ ] `/dashboard`
- [ ] `/patients`
- [ ] `/patients/:uhid`
- [ ] `/appointments`
- [ ] `/consultation`
- [ ] `/billing`
- [ ] `/billing/insurance`
- [ ] `/finance`
- [ ] `/payroll`
- [ ] `/pharmacy`
- [ ] `/labs`
- [ ] `/labs/templates`
- [ ] `/beds`
- [ ] `/beds/insights`
- [ ] `/beds/:wardId/:bedId`
- [ ] `/surgeries`
- [ ] `/surgeries/templates`
- [ ] `/hr`
- [ ] `/hr/:id`
- [ ] `/admin`
- [ ] `/layout-config`
- [ ] `/assets`
- [ ] `/audit`
- [ ] `/intelligence`
- [ ] `/intelligence/:sectionParam`
- [ ] `/reports/intelligence`
- [ ] `/profile`

## 4) Per-Page Acceptance Criteria (Definition of Done)

For each route above:

- [ ] Primary action button is clear and visible above the fold.
- [ ] Form validation is complete (required fields, format checks, inline error messages).
- [ ] Search/filter/sort behaviors are predictable and resettable.
- [ ] Table/list supports empty data and no-result states.
- [ ] Dangerous actions have confirmation dialogs.
- [ ] Success/failure feedback appears via toast or inline status.
- [ ] Keyboard navigation works for all form controls and dialogs.
- [ ] Labels are explicit; no ambiguous field naming.
- [ ] Page loads in acceptable time with realistic mock data.
- [ ] Print views (where applicable) match final layout and data structure.

## 5) Design System Completion

- [ ] Finalize color token usage from `hospitalConfig` (primary/accent/gradient behavior).
- [ ] Standardize spacing scale and section headers across pages.
- [ ] Standardize button hierarchy (primary, secondary, danger, ghost).
- [ ] Standardize input states (default, focus, error, disabled).
- [ ] Standardize cards, tables, and tabs to a single visual language.
- [ ] Standardize date/time/currency formatting across modules.
- [ ] Remove duplicate UI patterns and merge into shared components.

## 6) UX Quality Gates

- [ ] Accessibility pass: semantic labels, focus order, contrast, aria for dialogs.
- [ ] Responsive pass at key widths (360, 768, 1024, 1440).
- [ ] Error recovery pass (network fail simulation with mocked errors).
- [ ] Permission/role pass (wrong-role access handled gracefully).
- [ ] Visual consistency pass for all major modules.

## 7) Backend Handoff Pack (Create After UI Freeze)

Create these before writing backend:

- [ ] Screen-to-API mapping sheet (which screen needs which data/action).
- [ ] Endpoint contract draft per module (method, path, request, response).
- [ ] Validation schema definitions for form submissions.
- [ ] Error code catalog and frontend handling map.
- [ ] Pagination/filter/sort contract spec for table-heavy pages.
- [ ] Auth + role matrix (what each role can read/write).

## 8) Suggested Execution Order (7-Day Sprint)

Day 1:
- [ ] P0 Login + Patients
- [ ] P0 Appointments

Day 2:
- [ ] P0 Billing + print flows
- [ ] P0 Pharmacy

Day 3:
- [ ] P0 Labs
- [ ] P1 Beds

Day 4:
- [ ] P1 Surgeries + templates
- [ ] P1 HR + profiles

Day 5:
- [ ] P1 Admin + layout + permissions

Day 6:
- [ ] P2 Intelligence + Audit + Assets

Day 7:
- [ ] Full regression + responsive + accessibility pass
- [ ] Lock UI freeze and publish backend handoff pack

## 9) Rule Before Backend

Only start backend when:

- [ ] P0 and P1 flows are `Ready`.
- [ ] Route checklist is >= 90% complete.
- [ ] UX quality gates are passed.
- [ ] Backend handoff pack is documented.
