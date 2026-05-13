import type { LabTemplate, LabTemplateSection, TemplateSectionType } from '../data/labTemplateCatalog';

export type LabReportTemplateTable = {
    columns: string[];
    rows: string[][];
};

export type LabReportTemplateSection = {
    id?: string;
    label: string;
    type: TemplateSectionType;
    value?: string;
    table?: LabReportTemplateTable;
};

export type LabReportTemplateContext = {
    patient_name?: string;
    patient_uhid?: string;
    patient_age?: string;
    patient_gender?: string;
    ordering_physician?: string;
    lab_technician?: string;
    sample_type?: string;
    collection_date?: string;
    collection_time?: string;
    diagnosis?: string;
};

const replaceTokens = (value: string, context: LabReportTemplateContext = {}) =>
    String(value || '').replace(/\{\{(.*?)\}\}/g, (_, token) => {
        const key = String(token || '').trim().toLowerCase() as keyof LabReportTemplateContext;
        return context[key] || '';
    });

const normalizeTable = (section: LabTemplateSection, context: LabReportTemplateContext): LabReportTemplateTable | undefined => {
    const columns = (section.table?.columns || []).map(column => replaceTokens(column, context));
    const rows = (section.table?.rows || []).map(row => row.map(cell => replaceTokens(cell || '', context)));
    if (!columns.length && !rows.length) return undefined;
    return { columns, rows };
};

export const buildLabReportTemplateSections = (
    template: Pick<LabTemplate, 'sections'> | null | undefined,
    context: LabReportTemplateContext = {}
): LabReportTemplateSection[] => {
    if (!template) return [];
    return (template.sections || [])
        .map((section) => {
            const rendered: LabReportTemplateSection = {
                id: section.id,
                label: section.label,
                type: section.type,
                value: replaceTokens(section.value || '', context)
            };
            if (section.type === 'table') {
                rendered.table = normalizeTable(section, context);
            }
            return rendered;
        })
        .filter(section => {
            if (!String(section.label || '').trim()) return false;
            if (section.type === 'table') return Boolean(section.table?.columns.length || section.table?.rows.length);
            return Boolean(String(section.value || '').trim()) || section.type === 'text' || section.type === 'textarea';
        });
};

export const parseTemplateSectionsFromStructuredData = (raw?: string): LabReportTemplateSection[] => {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw) as { templateSections?: LabReportTemplateSection[] };
        if (!Array.isArray(parsed.templateSections)) return [];
        return parsed.templateSections
            .map(section => ({
                id: section.id,
                label: String(section.label || ''),
                type: (section.type || 'text') as TemplateSectionType,
                value: section.value ? String(section.value) : '',
                table: section.table && Array.isArray(section.table.columns) && Array.isArray(section.table.rows)
                    ? {
                        columns: section.table.columns.map(String),
                        rows: section.table.rows.map(row => Array.isArray(row) ? row.map(String) : [])
                    }
                    : undefined
            }))
            .filter(section => String(section.label || section.value || '').trim() || section.table?.columns.length || section.table?.rows.length);
    } catch {
        return [];
    }
};

const isTableLine = (line: string) =>
    line.includes('|') && line.split('|').map(cell => cell.trim()).filter(Boolean).length > 1;

export const parseTemplateSectionsFromSnapshot = (snapshot?: string): LabReportTemplateSection[] =>
    String(snapshot || '')
        .split(/\n\s*\n/)
        .map(block => block.trim())
        .filter(Boolean)
        .map((block, index) => {
            const [firstLine = '', ...restLines] = block.split('\n');
            const colonIndex = firstLine.indexOf(':');
            const label = colonIndex >= 0 ? firstLine.slice(0, colonIndex).trim() : `Template Section ${index + 1}`;
            const firstValue = colonIndex >= 0 ? firstLine.slice(colonIndex + 1).trim() : firstLine.trim();
            const contentLines = [firstValue, ...restLines].filter(line => String(line || '').trim());
            const tableLines = contentLines.filter(isTableLine);
            if (tableLines.length > 0) {
                const rows = tableLines.map(line =>
                    line
                        .replace(/^\|/, '')
                        .replace(/\|$/, '')
                        .split('|')
                        .map(cell => cell.trim())
                );
                const hasSeparator = rows.length > 1 && rows[1].every(cell => /^-+$/.test(cell.replace(/\s/g, '')));
                return {
                    label,
                    type: 'table' as TemplateSectionType,
                    value: '',
                    table: {
                        columns: rows[0] || [],
                        rows: hasSeparator ? rows.slice(2) : rows.slice(1)
                    }
                };
            }
            return {
                label,
                type: 'text' as TemplateSectionType,
                value: contentLines.join('\n')
            };
        });

export const getReportTemplateSections = (rawStructuredData?: string, templateSnapshot?: string) => {
    const structuredSections = parseTemplateSectionsFromStructuredData(rawStructuredData);
    return structuredSections.length ? structuredSections : parseTemplateSectionsFromSnapshot(templateSnapshot);
};
