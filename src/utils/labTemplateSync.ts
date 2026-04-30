import type { TariffItem } from '../context/dataStore';
import { buildDefaultLabTemplates, type LabTemplate, type LabTemplateSection } from '../data/labTemplateCatalog';

export type LabTestTemplateLink = {
    templateId?: string;
    templateName?: string;
    templateVersion?: number;
};

export type LabTestOption = {
    id: string;
    name: string;
    price: number;
    category: string;
    sample: string;
} & LabTestTemplateLink;

const slugify = (value?: string) =>
    String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36) || 'lab-template';

const canonicalize = (value?: string) =>
    String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');

const collapse = (value?: string) => canonicalize(value).replace(/\s+/g, '');
const tokenSet = (value?: string) => new Set(canonicalize(value).split(' ').filter(Boolean));

const sameCategory = (template: LabTemplate, category?: string) => {
    const normalizedCategory = canonicalize(category);
    if (!normalizedCategory) return true;
    return canonicalize(template.category) === normalizedCategory || canonicalize(template.department) === normalizedCategory;
};

const isTokenSubsetMatch = (left?: string, right?: string) => {
    const leftTokens = tokenSet(left);
    const rightTokens = tokenSet(right);
    if (leftTokens.size === 0 || rightTokens.size === 0) return false;
    const [smaller, larger] = leftTokens.size <= rightTokens.size
        ? [leftTokens, rightTokens]
        : [rightTokens, leftTokens];
    let overlap = 0;
    for (const token of smaller) {
        if (!larger.has(token)) return false;
        overlap += 1;
    }
    return overlap >= 2;
};

export const normalizeLabText = canonicalize;

export const mergeLabTemplatesWithCatalog = (templates: LabTemplate[] = []): LabTemplate[] => {
    const merged = [...templates];
    const existingKeys = new Set(
        templates.map(template => `${canonicalize(template.testName)}::${canonicalize(template.category)}`)
    );

    buildDefaultLabTemplates().forEach(template => {
        const key = `${canonicalize(template.testName)}::${canonicalize(template.category)}`;
        if (existingKeys.has(key)) return;
        existingKeys.add(key);
        merged.push(template);
    });

    return merged;
};

export const findMatchingLabTemplate = (
    input: { testName?: string; category?: string; templateId?: string },
    templates: LabTemplate[] = []
): LabTemplate | null => {
    const requestedTemplateId = String(input.templateId || '').trim();
    if (requestedTemplateId) {
        const explicit = templates.find(template => template.id === requestedTemplateId);
        if (explicit) return explicit;
    }

    const normalizedName = canonicalize(input.testName);
    if (!normalizedName) return null;
    const collapsedName = collapse(input.testName);

    const categoryScoped = templates.filter(template => sameCategory(template, input.category));
    const searchPool = categoryScoped.length > 0 ? categoryScoped : templates;

    const exactName = searchPool.find(template => canonicalize(template.testName) === normalizedName);
    if (exactName) return exactName;

    const exactAlias = searchPool.find(template =>
        (template.aliases || []).some(alias => canonicalize(alias) === normalizedName)
    );
    if (exactAlias) return exactAlias;

    const collapsedNameMatch = searchPool.find(template => collapse(template.testName) === collapsedName);
    if (collapsedNameMatch) return collapsedNameMatch;

    const collapsedAliasMatch = searchPool.find(template =>
        (template.aliases || []).some(alias => collapse(alias) === collapsedName)
    );
    if (collapsedAliasMatch) return collapsedAliasMatch;

    const tokenSubsetMatch = searchPool.find(template =>
        isTokenSubsetMatch(template.testName, input.testName) ||
        (template.aliases || []).some(alias => isTokenSubsetMatch(alias, input.testName))
    );
    return tokenSubsetMatch || null;
};

export const syncLabTestOptionWithTemplate = (
    option: LabTestOption,
    templates: LabTemplate[] = []
): LabTestOption => {
    const linkedTemplate = findMatchingLabTemplate(
        {
            testName: option.name,
            category: option.category,
            templateId: option.templateId
        },
        templates
    );

    if (!linkedTemplate) {
        return {
            ...option,
            templateId: undefined,
            templateName: undefined,
            templateVersion: undefined
        };
    }

    return {
        ...option,
        templateId: linkedTemplate.id,
        templateName: linkedTemplate.testName,
        templateVersion: linkedTemplate.version
    };
};

const buildResultTableSection = (item: Partial<TariffItem>): LabTemplateSection => ({
    id: `SEC-${Date.now()}-RESULTS`,
    label: 'Result Table',
    type: 'table',
    value: '',
    required: true,
    table: {
        columns: ['Parameter', 'Result', 'Unit', 'Reference Range', 'Flag', 'Notes'],
        rows: [[
            String(item.name || 'Parameter 1'),
            '',
            String(item.reportingUnit || ''),
            String(item.referenceRange || ''),
            'pending',
            ''
        ]]
    }
});

export const buildLabTemplateFromTariffItem = (
    item: Partial<TariffItem>,
    actor: string
): LabTemplate => {
    const now = new Date().toISOString();
    const today = now.split('T')[0];
    const category = String(item.department || 'Custom').trim() || 'Custom';
    const sections: LabTemplateSection[] = [
        {
            id: `SEC-${Date.now()}-SAMPLE`,
            label: 'Sample Type',
            type: 'text',
            value: String(item.sampleType || 'Standard'),
            required: true
        },
        {
            id: `SEC-${Date.now()}-FASTING`,
            label: 'Fasting Required',
            type: 'text',
            value: item.fastingRequired ? 'Yes' : 'No',
            required: true
        },
        {
            id: `SEC-${Date.now()}-TAT`,
            label: 'Reporting TAT',
            type: 'text',
            value: item.tatHours ? `${item.tatHours} hrs` : 'To be defined',
            required: true
        },
        buildResultTableSection(item)
    ];

    return {
        id: `TPL-AUTO-${slugify(item.name)}-${Date.now().toString().slice(-6)}`,
        testName: String(item.name || '').trim(),
        category,
        aliases: [],
        sections,
        reportType: 'routine',
        status: 'draft',
        department: category,
        ownershipScope: 'department',
        effectiveFrom: today,
        effectiveTo: '',
        approvedBy: '',
        approvedAt: '',
        schemaVersion: 1,
        version: 1,
        updatedAt: now,
        updatedBy: actor || 'user',
        usageCount: 0,
        source: 'custom'
    };
};

export const syncTariffItemWithLabTemplate = (
    item: TariffItem,
    templates: LabTemplate[] = []
): TariffItem => {
    if (item.category !== 'lab') return item;

    const linkedTemplate = findMatchingLabTemplate(
        {
            testName: item.name,
            category: item.department,
            templateId: item.linkedTemplateId
        },
        templates
    );

    if (!linkedTemplate) {
        return {
            ...item,
            linkedTemplateId: undefined,
            linkedTemplateName: undefined,
            linkedTemplateVersion: undefined
        };
    }

    if (
        item.linkedTemplateId === linkedTemplate.id &&
        item.linkedTemplateName === linkedTemplate.testName &&
        item.linkedTemplateVersion === linkedTemplate.version
    ) {
        return item;
    }

    return {
        ...item,
        linkedTemplateId: linkedTemplate.id,
        linkedTemplateName: linkedTemplate.testName,
        linkedTemplateVersion: linkedTemplate.version
    };
};

export const syncTariffItemsWithLabTemplates = (
    tariffItems: TariffItem[] = [],
    templates: LabTemplate[] = []
): TariffItem[] => tariffItems.map(item => syncTariffItemWithLabTemplate(item, templates));
