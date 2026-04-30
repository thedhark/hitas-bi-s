import { buildLabTemplateFromTariffItem, findMatchingLabTemplate, mergeLabTemplatesWithCatalog, syncLabTestOptionWithTemplate, syncTariffItemWithLabTemplate } from './labTemplateSync';
import type { TariffItem } from '../context/dataStore';
import type { LabTemplate } from '../data/labTemplateCatalog';

const templates: LabTemplate[] = [
    {
        id: 'TPL-GLU-FAST',
        testName: 'Blood Glucose - Fasting',
        category: 'Biochemistry',
        aliases: ['FBS', 'Fasting Blood Sugar'],
        sections: [],
        reportType: 'routine',
        status: 'active',
        department: 'Biochemistry',
        ownershipScope: 'department',
        effectiveFrom: '2026-04-29',
        effectiveTo: '',
        approvedBy: 'catalog',
        approvedAt: '2026-04-29T00:00:00.000Z',
        schemaVersion: 1,
        version: 2,
        updatedAt: '2026-04-29T00:00:00.000Z',
        updatedBy: 'catalog',
        usageCount: 4,
        source: 'catalog'
    },
    {
        id: 'TPL-GLU-PP',
        testName: 'Blood Glucose - Post Prandial',
        category: 'Biochemistry',
        aliases: ['PPBS', 'Post Prandial Blood Sugar'],
        sections: [],
        reportType: 'routine',
        status: 'active',
        department: 'Biochemistry',
        ownershipScope: 'department',
        effectiveFrom: '2026-04-29',
        effectiveTo: '',
        approvedBy: 'catalog',
        approvedAt: '2026-04-29T00:00:00.000Z',
        schemaVersion: 1,
        version: 3,
        updatedAt: '2026-04-29T00:00:00.000Z',
        updatedBy: 'catalog',
        usageCount: 4,
        source: 'catalog'
    }
];

describe('labTemplateSync', () => {
    it('matches by exact alias without drifting to unrelated templates', () => {
        const template = findMatchingLabTemplate(
            { testName: 'Fasting Blood Sugar', category: 'Biochemistry' },
            templates
        );

        expect(template?.id).toBe('TPL-GLU-FAST');
    });

    it('prefers explicit template ids when present on the selected test', () => {
        const linked = syncLabTestOptionWithTemplate(
            {
                id: 'TEST-1',
                name: 'Blood Glucose',
                category: 'Biochemistry',
                sample: 'Fluoride Plasma',
                price: 0,
                templateId: 'TPL-GLU-PP'
            },
            templates
        );

        expect(linked.templateId).toBe('TPL-GLU-PP');
        expect(linked.templateName).toBe('Blood Glucose - Post Prandial');
        expect(linked.templateVersion).toBe(3);
    });

    it('matches descriptive tariff test names against bundled function-test templates', () => {
        const mergedTemplates = mergeLabTemplatesWithCatalog([]);
        const template = findMatchingLabTemplate(
            { testName: 'Kidney Function Test (KFT)', category: 'Biochemistry' },
            mergedTemplates
        );

        expect(template?.testName).toBe('KFT / RFT (Kidney Function Test)');
    });

    it('backfills lab tariff items with the matching template link during sync', () => {
        const mergedTemplates = mergeLabTemplatesWithCatalog([]);
        const synced = syncTariffItemWithLabTemplate(
            {
                id: 'TRF-KFT-1',
                name: 'Kidney Function Test (KFT)',
                category: 'lab',
                type: 'fixed',
                status: 'active',
                department: 'Biochemistry',
                basePrice: 500
            } as TariffItem,
            mergedTemplates
        );

        expect(synced.linkedTemplateId).toBeTruthy();
        expect(synced.linkedTemplateName).toBe('KFT / RFT (Kidney Function Test)');
    });

    it('builds a draft template for brand new lab tests', () => {
        const template = buildLabTemplateFromTariffItem(
            {
                name: 'Serum Calcium',
                department: 'Biochemistry',
                sampleType: 'Serum',
                reportingUnit: 'mg/dL',
                referenceRange: '8.6-10.2',
                tatHours: 6,
                fastingRequired: false
            },
            'QA User'
        );

        expect(template.testName).toBe('Serum Calcium');
        expect(template.category).toBe('Biochemistry');
        expect(template.sections.some(section => section.label === 'Result Table' && section.type === 'table')).toBe(true);
    });
});
