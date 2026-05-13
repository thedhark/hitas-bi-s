import { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { useNavigate, useLocation } from 'react-router-dom';
import { resolveHospitalConfig, skipNextBackendStateSync, useDataStore, type LabOrder } from '../context/dataStore';
import { useToast } from '../components/ui/Toast';
import Modal from '../components/ui/Modal';
import PrintPreviewFrame from '../components/ui/PrintPreviewFrame';
import PrintableLabReport from '../components/ui/PrintableLabReport';
import { FormField, FormInput, FormSearchSelect, FormTextarea } from '../components/ui/form';
import {
    LAB_TEMPLATE_CATALOG,
    REQUIRED_SECTIONS_BY_CATEGORY,
    DEFAULT_DOMAINS,
    LAB_TEMPLATE_REPORT_TYPES,
    LAB_TEMPLATE_STATUS_OPTIONS,
    buildDefaultLabTemplates,
    type LabTemplate,
    type LabTemplateSection,
    type TemplateSectionType
} from '../data/labTemplateCatalog';
import { downloadBlobContent, sanitizeDownloadName } from '../utils/downloads';
import { buildLabReportTemplateSections } from '../utils/labReportTemplateContent';
import { resolveServiceLabels } from '../utils/serviceLabels';
import { updateLabOrder as updateLabOrderRequest } from '../utils/api';

const normalizeCategory = (raw: string) => (raw || '').trim() || 'Custom';

const ensureTemplateSections = (sections: LabTemplateSection[], category: string) => {
    const normalized = normalizeCategory(category);
    const required = REQUIRED_SECTIONS_BY_CATEGORY[normalized] || REQUIRED_SECTIONS_BY_CATEGORY.Custom;
    const existingLabels = new Set(sections.map(s => s.label.trim()));
    const missingRequired = required.filter(label => !existingLabels.has(label));
    const missingSections = missingRequired.map((label, idx) => ({
        id: `REQ-${Date.now()}-${idx + 1}`,
        label,
        type: 'text' as TemplateSectionType,
        value: '',
        required: true
    }));
    return [...sections, ...missingSections];
};

const defaultTableSection = () => ({
    columns: ['Sample Type', 'Sample Size'],
    rows: [['', '']]
});

const ensureTableShape = (section: LabTemplateSection) => {
    const current = section.table;
    const columns = (current?.columns || [])
        .map(c => (typeof c === 'string' ? c : ''))
        .slice(0, 12);
    const safeColumns = columns.length > 0 ? columns : ['Sample Type', 'Sample Size'];
    const rows = (current?.rows || []).map(row => {
        const normalized = [...row].slice(0, safeColumns.length);
        while (normalized.length < safeColumns.length) normalized.push('');
        return normalized;
    });
    const safeRows = rows.length > 0 ? rows : [Array.from({ length: safeColumns.length }, () => '')];
    return { columns: safeColumns, rows: safeRows };
};

const serializeTableSection = (section: LabTemplateSection) => {
    const table = ensureTableShape(section);
    const header = `| ${table.columns.join(' | ')} |`;
    const separator = `| ${table.columns.map(() => '---').join(' | ')} |`;
    const body = table.rows.map(row => `| ${row.map(cell => cell || '').join(' | ')} |`).join('\n');
    return [header, separator, body].filter(Boolean).join('\n');
};

const serializeSections = (sections: LabTemplateSection[]) =>
    sections
        .filter(section => {
            if (!section.label.trim()) return false;
            if (section.type === 'table') return true;
            return section.value.trim().length > 0;
        })
        .map(section => {
            if (section.type === 'table') {
                return `${section.label.trim()}:\n${serializeTableSection(section)}`;
            }
            return `${section.label.trim()}: ${section.value.trim()}`;
        })
        .join('\n\n');

const escapeHtml = (value: string) =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const renderDocLikeHtml = (rawText: string) => {
    const lines = rawText.split('\n');
    let html: string[] = [];
    let listBuffer: string[] = [];
    let tableBuffer: string[] = [];

    const flushList = () => {
        if (!listBuffer.length) return;
        html.push(`<ul>${listBuffer.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
        listBuffer = [];
    };

    const flushTable = () => {
        if (!tableBuffer.length) return;
        const rows = tableBuffer
            .map(line => line.trim())
            .filter(line => /^\|.*\|$/.test(line))
            .map(line => line.slice(1, -1).split('|').map(cell => cell.trim()));
        if (!rows.length) {
            tableBuffer = [];
            return;
        }
        const hasSeparator = rows.length > 1 && rows[1].every(cell => /^-+$/.test(cell.replace(/\s/g, '')));
        const header = rows[0] || [];
        const bodyRows = hasSeparator ? rows.slice(2) : rows.slice(1);
        html.push(`
            <table class="doc-table">
                <thead><tr>${header.map(cell => `<th>${escapeHtml(cell || '')}</th>`).join('')}</tr></thead>
                <tbody>${bodyRows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell || '')}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
        `);
        tableBuffer = [];
    };

    lines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
            flushList();
            flushTable();
            return;
        }
        if (/^\|.*\|$/.test(trimmed)) {
            flushList();
            tableBuffer.push(trimmed);
            return;
        }
        flushTable();
        if (trimmed.startsWith('- ')) {
            listBuffer.push(trimmed.slice(2));
            return;
        }
        flushList();
        if (trimmed.startsWith('## ')) {
            html.push(`<h4>${escapeHtml(trimmed.slice(3))}</h4>`);
            return;
        }
        if (trimmed.startsWith('# ')) {
            html.push(`<h3>${escapeHtml(trimmed.slice(2))}</h3>`);
            return;
        }
        html.push(`<p>${escapeHtml(trimmed)}</p>`);
    });

    flushList();
    flushTable();
    return html.join('');
};

const withPreviewTokens = (templateText: string, context: Record<string, string>) =>
    templateText.replace(/\{\{(.*?)\}\}/g, (_, token) => context[token.trim()] || '');

const buildNoteText = (template: LabTemplate, context: Record<string, string>) => {
    const raw = serializeSections(template.sections);
    return withPreviewTokens(raw, context);
};

const withPreviewDefaults = (context: Record<string, string>) => ({
    patient_name: context.patient_name || 'Rahul Sharma',
    patient_uhid: context.patient_uhid || 'MRN12345',
    patient_age: context.patient_age || '32',
    patient_gender: context.patient_gender || 'M',
    ordering_physician: context.ordering_physician || 'Dr. A. Mehta',
    lab_technician: context.lab_technician || 'Ms. R. Patel',
    sample_type: context.sample_type || 'Serum',
    collection_date: context.collection_date || new Date().toISOString().split('T')[0],
    collection_time: context.collection_time || '09:30',
    diagnosis: context.diagnosis || 'Routine health screening'
});

const splitListItems = (value: string): string[] =>
    value
        .split(/\n/)
        .map(v => v.replace(/^[\u2022\-]\s?/, '').trim())
        .filter(Boolean);

const LAB_TEMPLATE_ROLE_POLICY: Record<string, { create: boolean; edit: boolean; approve: boolean; retire: boolean; delete: boolean }> = {
    'Super Admin': { create: true, edit: true, approve: true, retire: true, delete: true },
    Admin: { create: true, edit: true, approve: true, retire: true, delete: true },
    'Chief Medical Officer': { create: true, edit: true, approve: true, retire: true, delete: false },
    'Lab Technician': { create: true, edit: true, approve: false, retire: false, delete: false },
    'Senior Consultant': { create: true, edit: true, approve: true, retire: true, delete: false },
    Doctor: { create: true, edit: true, approve: false, retire: false, delete: false },
    'Senior Doctor': { create: true, edit: true, approve: true, retire: true, delete: false },
    'Junior Doctor': { create: true, edit: true, approve: false, retire: false, delete: false }
};

const getRolePolicy = (role?: string) => {
    if (!role) return { create: false, edit: false, approve: false, retire: false, delete: false };
    return LAB_TEMPLATE_ROLE_POLICY[role] || { create: false, edit: false, approve: false, retire: false, delete: false };
};

const ensureScalableLabTemplate = (template: LabTemplate, actor: string): LabTemplate => ({
    ...template,
    reportType: template.reportType || 'routine',
    status: template.status || (template.source === 'catalog' ? 'active' : 'draft'),
    department: template.department || template.category || 'General',
    ownershipScope: template.ownershipScope || 'department',
    effectiveFrom: template.effectiveFrom || new Date().toISOString().split('T')[0],
    effectiveTo: template.effectiveTo || '',
    approvedBy: template.approvedBy || (template.source === 'catalog' ? 'catalog' : ''),
    approvedAt: template.approvedAt || (template.source === 'catalog' ? new Date().toISOString() : ''),
    schemaVersion: template.schemaVersion || 1,
    updatedBy: template.updatedBy || actor || 'user'
});

export default function LabTemplatesPage() {
    const { state, dispatch } = useDataStore();
    const { addToast } = useToast();
    const navigate = useNavigate();
    const location = useLocation();
    const currentRole = state.currentUser?.role;
    const currentUserName = state.currentUser?.name || 'user';
    const rolePolicy = getRolePolicy(currentRole);
    const hospitalConfig = resolveHospitalConfig(state.hospitalConfig, state.currentUser);
    const serviceLabels = resolveServiceLabels(state.hospitalConfig);

    const catalogTemplates = useMemo(() => buildDefaultLabTemplates(), []);
    const templates = useMemo(() => {
        const existingTemplates = state.labTemplates || [];
        const existingKeys = new Set(existingTemplates.map(t => `${String(t.testName || '').toLowerCase()}::${String(t.category || '').toLowerCase()}`));
        const missingCatalogTemplates = catalogTemplates.filter(t => !existingKeys.has(`${t.testName.toLowerCase()}::${t.category.toLowerCase()}`));
        return [...existingTemplates, ...missingCatalogTemplates];
    }, [state.labTemplates, catalogTemplates]);
    const favorites = state.labTemplateMeta?.favorites || [];
    const recent = state.labTemplateMeta?.recent || [];

    const [categoryFilter, setCategoryFilter] = useState('');
    const [selectedTemplateId, setSelectedTemplateId] = useState('');
    const [previewTemplate, setPreviewTemplate] = useState<LabTemplate | null>(null);
    const [sectionFocus, setSectionFocus] = useState<number | null>(null);
    const [newTestName, setNewTestName] = useState('');
    const [newCategory, setNewCategory] = useState('');
    const [newCategoryError, setNewCategoryError] = useState(false);
    const [showNoteModal, setShowNoteModal] = useState(false);
    const selectedTemplateRef = useRef<LabTemplate | null>(null);
    const templateBuilderRef = useRef<HTMLDivElement | null>(null);
    const [noteContext, setNoteContext] = useState({
        patient_name: '',
        patient_uhid: '',
        patient_age: '',
        patient_gender: '',
        ordering_physician: '',
        lab_technician: '',
        sample_type: '',
        collection_date: new Date().toISOString().split('T')[0],
        collection_time: '',
        diagnosis: ''
    });
    const [noteText, setNoteText] = useState('');
    const [autoSyncNote, setAutoSyncNote] = useState(true);
    const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
    const linkedWorkflowContext = useMemo(() => {
        const routeState = (location.state || {}) as { orderId?: string; patientUhid?: string; templateId?: string };
        return {
            orderId: String(routeState.orderId || ''),
            patientUhid: String(routeState.patientUhid || ''),
            templateId: String(routeState.templateId || '')
        };
    }, [location.state]);
    const hasLinkedWorkflowOrder = Boolean(linkedWorkflowContext.orderId || linkedWorkflowContext.patientUhid);

    const templateLibrary = useMemo(
        () => templates.map(t => ensureScalableLabTemplate({ ...t, category: normalizeCategory(t.category) }, currentUserName)),
        [templates, currentUserName]
    );

    useEffect(() => {
        const needsNormalization = (templates || []).filter(t => {
            const categoryMismatch = normalizeCategory(t.category) !== t.category;
            const missingScaleFields = !t.reportType || !t.status || !t.department || !t.ownershipScope || !t.effectiveFrom || t.schemaVersion === undefined;
            return categoryMismatch || missingScaleFields;
        });
        if (needsNormalization.length === 0) return;
        needsNormalization.forEach(t => {
            const normalized = ensureScalableLabTemplate({ ...t, category: normalizeCategory(t.category) }, currentUserName);
            dispatch({ type: 'UPDATE_LAB_TEMPLATE', payload: normalized });
        });
    }, [templates, dispatch, currentUserName]);

    const categories = useMemo(() => {
        const counts: Record<string, number> = {};
        templateLibrary.forEach(template => {
            const normalized = normalizeCategory(template.category);
            counts[normalized] = (counts[normalized] || 0) + 1;
        });
        DEFAULT_DOMAINS.forEach(domain => {
            const normalized = normalizeCategory(domain);
            if (!counts[normalized]) counts[normalized] = 0;
        });
        return Object.entries(counts).map(([category, count]) => ({ category, count }));
    }, [templateLibrary]);

    const categoryTemplates = useMemo(() => {
        const map: Record<string, LabTemplate[]> = {};
        templateLibrary.forEach(template => {
            const normalized = normalizeCategory(template.category);
            if (!map[normalized]) map[normalized] = [];
            map[normalized].push({ ...template, category: normalized });
        });
        Object.keys(map).forEach(category => {
            map[category].sort((a, b) => a.testName.localeCompare(b.testName));
        });
        return map;
    }, [templateLibrary]);
    const visibleTemplates = useMemo(() => {
        const normalized = normalizeCategory(categoryFilter);
        if (normalized && categoryTemplates[normalized]) {
            return categoryTemplates[normalized];
        }
        return [...templateLibrary].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }, [categoryFilter, categoryTemplates, templateLibrary]);

    const selectedTemplate = templateLibrary.find(t => t.id === selectedTemplateId) || null;

    useEffect(() => {
        if (!showNoteModal || !selectedTemplate) return;
        if (!autoSyncNote) return;
        setNoteText(buildNoteText(selectedTemplate, noteContext));
    }, [showNoteModal, selectedTemplate, noteContext, autoSyncNote]);

    useEffect(() => {
        selectedTemplateRef.current = selectedTemplate;
    }, [selectedTemplate]);

    useEffect(() => {
        if (!linkedWorkflowContext.orderId && !linkedWorkflowContext.patientUhid && !linkedWorkflowContext.templateId) return;
        const linkedOrder = (state.labOrders || []).find(order =>
            (linkedWorkflowContext.orderId && order.id === linkedWorkflowContext.orderId) ||
            (linkedWorkflowContext.patientUhid && order.patientUhid === linkedWorkflowContext.patientUhid)
        );
        const linkedPatient = linkedOrder
            ? (state.patients || []).find(patient => patient.uhid === linkedOrder.patientUhid)
            : null;
        const linkedTemplateId =
            linkedWorkflowContext.templateId ||
            linkedOrder?.templateId ||
            '';
        if (linkedTemplateId) {
            const linkedTemplate = templateLibrary.find(template => template.id === linkedTemplateId);
            if (linkedTemplate) {
                setCategoryFilter(normalizeCategory(linkedTemplate.category));
            }
            setSelectedTemplateId(linkedTemplateId);
        }
        setNoteContext(prev => ({
            ...prev,
            patient_name: linkedPatient?.name || prev.patient_name,
            patient_uhid: linkedOrder?.patientUhid || prev.patient_uhid,
            patient_age: linkedPatient?.age ? String(linkedPatient.age) : prev.patient_age,
            patient_gender: linkedPatient?.gender || prev.patient_gender,
            ordering_physician: linkedOrder?.doctorId || prev.ordering_physician,
            sample_type: prev.sample_type || 'Serum',
            collection_date: linkedOrder?.date || prev.collection_date,
            collection_time: linkedOrder?.orderedAt || prev.collection_time,
            diagnosis: linkedOrder?.provisionalDiagnosis || prev.diagnosis
        }));
    }, [linkedWorkflowContext, state.labOrders, state.patients, templateLibrary]);

    const applyVoiceValue = useCallback(
        (sectionId: string, value: string) => {
            const template = selectedTemplateRef.current;
            if (!template) return;
            if (!rolePolicy.edit) return;
            const nextSections = template.sections.map(section =>
                section.id === sectionId ? { ...section, value } : section
            );
            dispatch({
                type: 'UPDATE_LAB_TEMPLATE',
                payload: {
                    ...template,
                    sections: nextSections,
                    updatedAt: new Date().toISOString(),
                    updatedBy: currentUserName
                }
            });
        },
        [dispatch, currentUserName, rolePolicy.edit]
    );

    const handleVoiceUnsupported = useCallback(
        () => addToast('Voice input not supported in this browser', 'error'),
        [addToast]
    );

    const {
        activeSectionId: listeningSectionId,
        phase: voicePhase,
        toggle: toggleVoiceInput
    } = useSpeechDictation({
        onUnsupported: handleVoiceUnsupported,
        onLiveText: applyVoiceValue,
        onFinalizeText: applyVoiceValue
    });

    const scrollToTemplateBuilder = useCallback(() => {
        requestAnimationFrame(() => {
            templateBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }, []);

    const selectTemplate = (template: LabTemplate, options?: { scroll?: boolean }) => {
        setSelectedTemplateId(template.id);
        dispatch({ type: 'ADD_LAB_TEMPLATE_RECENT', payload: { templateId: template.id } });
        if (options?.scroll !== false) {
            scrollToTemplateBuilder();
        }
    };

    const handleCategorySelect = useCallback((category: string) => {
        const normalized = normalizeCategory(category);
        setCategoryFilter(normalized);
        setExpandedCategory(normalized);
        const templatesForCategory = categoryTemplates[normalized] || [];
        if (templatesForCategory.length > 0) {
            selectTemplate(templatesForCategory[0], { scroll: true });
            return;
        }
        scrollToTemplateBuilder();
    }, [categoryTemplates, scrollToTemplateBuilder]);

    const updateTemplateField = (updates: Partial<LabTemplate>, options?: { bumpVersion?: boolean }) => {
        if (!selectedTemplate) return;
        if (!rolePolicy.edit) {
            addToast('You do not have permission to edit templates', 'error');
            return;
        }
        const updated: LabTemplate = {
            ...selectedTemplate,
            ...updates,
            version: options?.bumpVersion ? selectedTemplate.version + 1 : selectedTemplate.version,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUserName
        };
        const existsInState = (state.labTemplates || []).some(t => t.id === selectedTemplate.id);
        dispatch({ type: existsInState ? 'UPDATE_LAB_TEMPLATE' : 'ADD_LAB_TEMPLATE', payload: updated });
    };

    const addSection = () => {
        if (!selectedTemplate) return;
        const nextSections = [
            ...selectedTemplate.sections,
            { id: `SEC-${Date.now()}`, label: '', type: 'text' as TemplateSectionType, value: '' }
        ];
        updateTemplateField({ sections: nextSections });
    };

    const addRequiredSectionsForCategory = (template: LabTemplate) => {
        const enforced = ensureTemplateSections(template.sections, template.category || 'Custom');
        if (enforced.length !== template.sections.length) {
            updateTemplateField({ sections: enforced });
        }
    };

    const updateSection = (index: number, field: keyof LabTemplateSection, value: string | boolean) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) =>
            idx === index ? { ...section, [field]: value } : section
        );
        updateTemplateField({ sections: nextSections });
    };

    const appendDocSnippet = (sectionIndex: number, snippet: string) => {
        if (!selectedTemplate) return;
        const section = selectedTemplate.sections[sectionIndex];
        if (!section) return;
        const base = section.value || '';
        const nextValue = `${base}${base && !base.endsWith('\n') ? '\n' : ''}${snippet}`;
        updateSection(sectionIndex, 'value', nextValue);
    };

    const updateSectionType = (index: number, type: TemplateSectionType) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== index) return section;
            if (type === 'table') {
                return {
                    ...section,
                    type: 'table' as TemplateSectionType,
                    table: section.table ? ensureTableShape(section) : defaultTableSection(),
                    value: section.value || ''
                };
            }
            return {
                ...section,
                type,
                table: undefined
            };
        });
        updateTemplateField({ sections: nextSections });
    };

    const updateTableColumn = (sectionIndex: number, columnIndex: number, value: string) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            const nextColumns = [...table.columns];
            nextColumns[columnIndex] = value;
            return { ...section, table: { ...table, columns: nextColumns } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const addTableColumn = (sectionIndex: number) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            if (table.columns.length >= 12) return section;
            const nextColumns = [...table.columns, `Header ${table.columns.length + 1}`];
            const nextRows = table.rows.map(row => [...row, '']);
            return { ...section, table: { columns: nextColumns, rows: nextRows } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const removeTableColumn = (sectionIndex: number, columnIndex: number) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            if (table.columns.length <= 1) return section;
            const nextColumns = table.columns.filter((_, i) => i !== columnIndex);
            const nextRows = table.rows.map(row => row.filter((_, i) => i !== columnIndex));
            return { ...section, table: { columns: nextColumns, rows: nextRows } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const updateTableCell = (sectionIndex: number, rowIndex: number, columnIndex: number, value: string) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            const nextRows = table.rows.map((row, rIdx) => {
                if (rIdx !== rowIndex) return row;
                const nextRow = [...row];
                nextRow[columnIndex] = value;
                return nextRow;
            });
            return { ...section, table: { ...table, rows: nextRows } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const addTableRow = (sectionIndex: number) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            return { ...section, table: { ...table, rows: [...table.rows, Array.from({ length: table.columns.length }, () => '')] } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const removeTableRow = (sectionIndex: number, rowIndex: number) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.map((section, idx) => {
            if (idx !== sectionIndex) return section;
            const table = ensureTableShape(section);
            if (table.rows.length <= 1) return section;
            return { ...section, table: { ...table, rows: table.rows.filter((_, i) => i !== rowIndex) } };
        });
        updateTemplateField({ sections: nextSections });
    };

    const removeSection = (index: number) => {
        if (!selectedTemplate) return;
        const nextSections = selectedTemplate.sections.filter((_, idx) => idx !== index);
        updateTemplateField({ sections: nextSections });
    };

    const handleSaveTemplate = () => {
        if (!rolePolicy.edit) {
            addToast('You do not have permission to save templates', 'error');
            return;
        }
        if (!selectedTemplate) {
            addToast('Create or select a template first', 'error');
            return;
        }
        const cleanedSections = selectedTemplate.sections.filter(section => {
            if (!section.label.trim()) return false;
            if (section.type === 'table') return true;
            return section.value.trim().length > 0;
        });
        if (cleanedSections.length === 0) {
            addToast('Add at least one section before saving', 'error');
            return;
        }
        const enforcedSections = ensureTemplateSections(cleanedSections, selectedTemplate.category || 'Custom');
        const missingRequired = enforcedSections.some(s => {
            if (!s.required) return false;
            if (!s.label.trim()) return true;
            if (s.type === 'table') {
                const table = ensureTableShape(s);
                return table.columns.some(c => !c.trim());
            }
            return !s.value.trim();
        });
        if (missingRequired) {
            addToast('Fill all required sections before saving', 'error');
            updateTemplateField({ sections: enforcedSections });
            return;
        }
        updateTemplateField({ sections: enforcedSections }, { bumpVersion: true });
        addToast('Template saved successfully', 'success');
    };

    const createNewTemplate = () => {
        if (!rolePolicy.create) {
            addToast('You do not have permission to create templates', 'error');
            return;
        }
        if (!newTestName.trim()) {
            addToast('Enter a test name to create a template', 'error');
            return;
        }
        if (!newCategory.trim()) {
            setNewCategoryError(true);
            addToast('Select a category before creating a template', 'error');
            return;
        }
        const now = new Date().toISOString();
        const template: LabTemplate = {
            id: `TPL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
            testName: newTestName.trim(),
            category: normalizeCategory(newCategory),
            aliases: [],
            reportType: 'routine',
            status: 'draft',
            department: normalizeCategory(newCategory),
            ownershipScope: 'department',
            effectiveFrom: new Date().toISOString().split('T')[0],
            effectiveTo: '',
            approvedBy: '',
            approvedAt: '',
            schemaVersion: 1,
            sections: [
                { id: `SEC-${Date.now()}-1`, label: 'testName', type: 'text', value: '' }
            ],
            version: 1,
            updatedAt: now,
            updatedBy: currentUserName,
            usageCount: 0,
            source: 'custom'
        };
        dispatch({ type: 'ADD_LAB_TEMPLATE', payload: template });
        setSelectedTemplateId(template.id);
        setNewTestName('');
        setNewCategory('');
        setNewCategoryError(false);
    };

    const resolveDoctorStaff = (doctorId?: string, doctorStaffId?: string) => {
        if (doctorStaffId) {
            const byStaffId = (state.staff || []).find(member => member.id === doctorStaffId);
            if (byStaffId) return byStaffId;
        }
        const ref = String(doctorId || '').trim();
        if (!ref) return null;
        const byId = (state.staff || []).find(member => member.id === ref);
        if (byId) return byId;
        const refLower = ref.toLowerCase();
        return (state.staff || []).find(member => String(member.name || '').trim().toLowerCase() === refLower) || null;
    };

    const pushReviewTasks = (template: LabTemplate) => {
        const approvers = (state.staff || []).filter(member =>
            ['Super Admin', 'Admin', 'Chief Medical Officer', 'Senior Doctor'].includes(String(member.role || ''))
        );
        approvers.forEach(approver => {
            const taskId = `LAB-TPL-REVIEW-${template.id}-${approver.id}`;
            if ((state.tasks || []).some(task => task.id === taskId)) return;
            const now = new Date();
            dispatch({
                type: 'ADD_TASK',
                payload: {
                    id: taskId,
                    staffId: approver.id,
                    assignedBy: state.currentUser?.id || 'system',
                    createdAt: now.toISOString(),
                    title: `Template Review: ${template.testName}`,
                    description: `Review and approve lab template "${template.testName}" (${template.category}). [TPL:${template.id}]`,
                    date: now.toISOString().split('T')[0],
                    startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                    endTime: '',
                    type: 'Task',
                    actionType: 'Template Review',
                    status: 'Pending',
                    priority: 'Medium',
                    visibility: 'Individual'
                }
            });
        });
    };

    const pushDoctorResultTasks = (template: LabTemplate) => {
        const matchedOrders = (state.labOrders || []).filter(order => {
            const byTemplate = order.templateId && order.templateId === template.id;
            const byName = String(order.testName || '').trim().toLowerCase() === String(template.testName || '').trim().toLowerCase();
            return (byTemplate || byName) && !!String(order.result || '').trim() && !!order.resultVerifiedAt;
        });
        matchedOrders.forEach(order => {
            const doctor = resolveDoctorStaff(order.doctorId, order.doctorStaffId);
            if (!doctor) return;
            const taskId = `LAB-TPL-PUBLISH-${template.id}-${order.id}`;
            if ((state.tasks || []).some(task => task.id === taskId)) return;
            const now = new Date();
            dispatch({
                type: 'ADD_TASK',
                payload: {
                    id: taskId,
                    staffId: doctor.id,
                    assignedBy: state.currentUser?.id || 'system',
                    createdAt: now.toISOString(),
                    title: `Lab Result Ready: ${order.testName}`,
                    description: `Approved template "${template.testName}" linked to patient ${order.patientUhid}. Review in patient portfolio. [LAB:${order.id}]`,
                    date: now.toISOString().split('T')[0],
                    startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                    endTime: '',
                    type: 'Task',
                    actionType: 'Result Review',
                    status: 'Pending',
                    priority: 'High',
                    visibility: 'Individual'
                }
            });
        });
        return matchedOrders.length;
    };
    const pushDoctorDeliveryTask = (order: LabOrder, template: LabTemplate) => {
        const doctor = resolveDoctorStaff(order.doctorId, order.doctorStaffId);
        if (!doctor) return;
        const taskId = `LAB-TPL-DELIVERED-${template.id}-${order.id}`;
        if ((state.tasks || []).some(task => task.id === taskId)) return;
        const now = new Date();
        dispatch({
            type: 'ADD_TASK',
            payload: {
                id: taskId,
                staffId: doctor.id,
                assignedBy: state.currentUser?.id || 'system',
                createdAt: now.toISOString(),
                title: `Lab Report Delivered: ${order.testName}`,
                description: `Published and delivered report for ${order.patientUhid}. Review in patient portfolio. [LAB:${order.id}]`,
                date: now.toISOString().split('T')[0],
                startTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
                endTime: '',
                type: 'Task',
                actionType: 'Result Review',
                status: 'Pending',
                priority: order.urgency === 'stat' ? 'High' : 'Medium',
                visibility: 'Individual'
            }
        });
    };
    const saveLabOrderThroughDelivery = async (sourceOrder: LabOrder, finalOrder: LabOrder) => {
        const statusPath: LabOrder['status'][] = ['ordered', 'sample-collected', 'processing', 'completed', 'delivered'];
        const currentIndex = statusPath.indexOf(String(sourceOrder.status || 'ordered') as LabOrder['status']);
        const startIndex = currentIndex >= 0 ? currentIndex : 0;
        let savedOrder: LabOrder = sourceOrder;
        for (let index = startIndex + 1; index < statusPath.length; index += 1) {
            const status = statusPath[index];
            const payload: LabOrder = {
                ...(status === 'completed' || status === 'delivered' ? finalOrder : savedOrder),
                id: savedOrder.id,
                status,
                sampleCollectedAt: savedOrder.sampleCollectedAt || finalOrder.sampleCollectedAt,
                sampleCollectedBy: savedOrder.sampleCollectedBy || finalOrder.sampleCollectedBy,
                accessionNo: savedOrder.accessionNo || finalOrder.accessionNo,
                processingStartedAt: savedOrder.processingStartedAt || finalOrder.processingStartedAt
            };
            savedOrder = await updateLabOrderRequest(savedOrder.id, payload as unknown as Record<string, unknown>) as LabOrder;
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_LAB_ORDER', payload: savedOrder });
        }
        if (sourceOrder.status === 'delivered') {
            savedOrder = await updateLabOrderRequest(sourceOrder.id, finalOrder as unknown as Record<string, unknown>) as LabOrder;
            skipNextBackendStateSync();
            dispatch({ type: 'UPDATE_LAB_ORDER', payload: savedOrder });
        }
        return savedOrder;
    };
    const deliverLinkedOrderFromTemplate = async (template: LabTemplate) => {
        if (!linkedWorkflowContext.orderId && !linkedWorkflowContext.patientUhid) return null;
        const linkedOrder = (state.labOrders || []).find(order =>
            (linkedWorkflowContext.orderId && order.id === linkedWorkflowContext.orderId) ||
            (linkedWorkflowContext.patientUhid && order.patientUhid === linkedWorkflowContext.patientUhid)
        );
        if (!linkedOrder) return null;
        const nowIso = new Date().toISOString();
        const ctx = withPreviewDefaults(noteContext);
        const payload = {
            schemaVersion: 1,
            orderId: linkedOrder.id,
            patientUhid: linkedOrder.patientUhid,
            templateId: template.id,
            templateName: template.testName,
            rows: [],
            templateSections: buildLabReportTemplateSections(template, ctx),
            interpretation: '',
            notes: '',
            enteredAt: nowIso,
            enteredBy: currentUserName
        };
        const completedOrder: LabOrder = {
            ...linkedOrder,
            status: 'completed',
            sampleCollectedAt: linkedOrder.sampleCollectedAt || nowIso,
            sampleCollectedBy: linkedOrder.sampleCollectedBy || currentUserName,
            accessionNo: linkedOrder.accessionNo || `ACC-${String(linkedOrder.orderNo || linkedOrder.id).replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase()}`,
            processingStartedAt: linkedOrder.processingStartedAt || nowIso,
            templateId: template.id,
            templateName: template.testName,
            templateVersion: template.version,
            templateSnapshot: serializeSections(template.sections),
            result: String(linkedOrder.result || '').trim() || `${template.testName} report published`,
            resultDetails: buildNoteText(template, ctx),
            resultStructuredData: JSON.stringify(payload),
            resultStructuredEnteredAt: nowIso,
            resultStructuredEnteredBy: currentUserName,
            resultEnteredAt: linkedOrder.resultEnteredAt || nowIso,
            resultVerifiedBy: currentUserName,
            resultVerifiedAt: nowIso,
            sharedWithDoctor: false
        };
        const deliveredOrder: LabOrder = {
            ...completedOrder,
            status: 'delivered',
            deliveredBy: currentUserName,
            deliveredAt: nowIso,
            resultSharedAt: nowIso,
            resultSharedBy: currentUserName,
            resultSharedStatus: 'sent',
            resultSharedChannels: ['doctor-dashboard'],
            sharedWithDoctor: false
        };
        const savedOrder = await saveLabOrderThroughDelivery(linkedOrder, deliveredOrder);
        pushDoctorDeliveryTask(savedOrder, template);
        return savedOrder;
    };

    const handleSubmitForReview = () => {
        if (!selectedTemplate) return;
        if (!rolePolicy.edit) {
            addToast('You do not have permission to submit templates for review', 'error');
            return;
        }
        updateTemplateField({ status: 'in_review' }, { bumpVersion: true });
        pushReviewTasks(selectedTemplate);
        addToast('Template moved to In Review and routed for approval', 'success');
    };
    const handlePublishLinkedResult = async () => {
        if (!selectedTemplate) return;
        if (!rolePolicy.edit) {
            addToast('You do not have permission to publish linked lab results', 'error');
            return;
        }
        try {
            const deliveredOrder = await deliverLinkedOrderFromTemplate(selectedTemplate);
            if (!deliveredOrder) {
                addToast('No linked lab order found to complete', 'error');
                return;
            }
            addToast('Result published and workflow delivered', 'success');
            navigate('/labs', { state: { orderId: deliveredOrder.id, activeTab: 'history' } });
        } catch (error) {
            addToast(error instanceof Error ? error.message : 'Unable to publish and deliver result.', 'error');
        }
    };

    const handleApproveAndPublish = async () => {
        if (!selectedTemplate) return;
        if (!rolePolicy.approve) {
            addToast('You do not have permission to approve/publish templates', 'error');
            return;
        }
        updateTemplateField({
            status: 'active',
            approvedBy: currentUserName,
            approvedAt: new Date().toISOString(),
            effectiveFrom: selectedTemplate.effectiveFrom || new Date().toISOString().split('T')[0]
        }, { bumpVersion: true });
        const deliveredOrder = await deliverLinkedOrderFromTemplate(selectedTemplate);
        const linkedCount = deliveredOrder ? 1 : pushDoctorResultTasks(selectedTemplate);
        addToast(linkedCount > 0
        ? `Template approved, published, and ${deliveredOrder ? 'delivered to the linked order' : `${linkedCount} linked patient result(s) routed to doctor insights`}.`
            : 'Template approved and published. It is now live for lab result workflows.',
        'success');
        if (deliveredOrder) {
            navigate('/labs', { state: { orderId: deliveredOrder.id, activeTab: 'history' } });
        }
    };

    const buildTemplatePreviewHtml = (template: LabTemplate) => {
        const ctx = withPreviewDefaults(noteContext);
        const rootStyles = window.getComputedStyle(document.documentElement);
        const brandPrimary = (rootStyles.getPropertyValue('--color-primary') || '#10B981').trim();
        const brandPrimaryLight = (rootStyles.getPropertyValue('--color-primary-light') || '#ecfdf5').trim();
        const brandPrimaryDark = (rootStyles.getPropertyValue('--color-primary-dark') || '#059669').trim();
        const hospitalName = hospitalConfig.name || 'Healthcare Facility';
        const hospitalAddress = [hospitalConfig.address, hospitalConfig.contact].filter(Boolean).join(', ');
        const hospitalContact = [hospitalConfig.phone, hospitalConfig.email].filter(Boolean).join(' | ');
        const hospitalLogo = String(hospitalConfig.logo || '').trim();
        const sectionHtml = template.sections.map(section => {
            const value = withPreviewTokens(section.value, ctx);
            if (section.type === 'table') {
                const table = ensureTableShape(section);
                const header = `<tr>${table.columns.map((col, colIdx) => `<th>${escapeHtml(withPreviewTokens(col || `Header ${colIdx + 1}`, ctx))}</th>`).join('')}</tr>`;
                const rows = table.rows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(withPreviewTokens(cell || '', ctx) || '-')}</td>`).join('')}</tr>`).join('');
                return `<div class="section"><div class="label">${escapeHtml(section.label)}</div><table class="report-table"><thead>${header}</thead><tbody>${rows}</tbody></table></div>`;
            }
            if (section.type === 'doc') {
                return `<div class="section"><div class="label">${escapeHtml(section.label)}</div><div class="doc-block">${renderDocLikeHtml(withPreviewTokens(value, ctx) || '&mdash;')}</div></div>`;
            }
            if (section.type === 'list') {
                const items = splitListItems(value);
                const list = items.length
                    ? `<ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
                    : '<div class="muted">-</div>';
                return `<div class="section"><div class="label">${escapeHtml(section.label)}</div>${list}</div>`;
            }
            if (section.type === 'textarea') {
                return `<div class="section"><div class="label">${escapeHtml(section.label)}</div><div class="para">${escapeHtml(value || '-')}</div></div>`;
            }
            return `<div class="section"><div class="label">${escapeHtml(section.label)}</div><div class="text">${escapeHtml(value || '-')}</div></div>`;
        }).join('');
        return `
            <html>
                <head>
                    <title>${escapeHtml(serviceLabels.labTemplate)} Preview</title>
                    <style>
                        body { font-family: Arial, sans-serif; margin: 24px; color: #0f172a; }
                        .letterhead { text-align: center; padding-bottom: 14px; border-bottom: 3px solid #0f172a; }
                        .brand-row { display: flex; align-items: center; justify-content: center; gap: 18px; }
                        .logo { width: 54px; height: 54px; border: 2px solid ${brandPrimary}; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: ${brandPrimary}; font-weight: 800; overflow: hidden; }
                        .logo img { width: 100%; height: 100%; object-fit: contain; }
                        .hospital { margin: 0; font-size: 28px; font-weight: 900; text-transform: uppercase; line-height: 1.05; }
                        .subtitle, .contact { display: inline-block; margin-top: 10px; padding: 2px 6px; background: #d1d5db; color: #334155; }
                        .subtitle { font-size: 17px; font-weight: 800; }
                        .contact { font-size: 12px; }
                        .header { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 2px solid ${brandPrimaryLight}; }
                        .title { font-size: 20px; font-weight: 800; }
                        .meta { font-size: 12px; color: #64748b; text-align: right; }
                        .patient { margin-top: 16px; display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
                        .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
                        .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: ${brandPrimary}; margin-bottom: 6px; font-weight: 700; }
                        .section { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; margin-top: 10px; }
                        .text, .para { font-size: 14px; }
                        .para { line-height: 1.6; }
                        .report-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
                        .report-table th, .report-table td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
                        .report-table th { background: ${brandPrimaryLight}; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: ${brandPrimaryDark}; }
                        .doc-block p { margin: 6px 0; font-size: 14px; line-height: 1.55; }
                        .doc-block h3 { margin: 10px 0 6px; font-size: 18px; font-weight: 700; }
                        .doc-block h4 { margin: 10px 0 6px; font-size: 15px; font-weight: 700; }
                        .doc-block ul { margin: 6px 0 0 20px; }
                        .doc-block .doc-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
                        .doc-block .doc-table th, .doc-block .doc-table td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
                        .doc-block .doc-table th { background: #f8fafc; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #334155; }
                        ul { margin: 6px 0 0 18px; padding: 0; }
                        li { margin: 4px 0; }
                        .muted { color: #94a3b8; }
                    </style>
                </head>
                <body>
                    <div class="letterhead">
                        <div class="brand-row">
                            <div class="logo">${hospitalLogo ? `<img src="${escapeHtml(hospitalLogo)}" alt="Hospital logo" />` : 'LB'}</div>
                            <div>
                                <h1 class="hospital">${escapeHtml(hospitalName)}</h1>
                                <div class="subtitle">${escapeHtml(hospitalConfig.subtitle || 'Medical Center & Research Institute')}</div><br/>
                                <div class="contact">${escapeHtml([hospitalAddress, hospitalContact].filter(Boolean).join(' | ') || 'Address not configured')}</div>
                            </div>
                        </div>
                    </div>
                    <div class="header">
                        <div>
                            <div class="title">${escapeHtml(template.testName)}</div>
                            <div class="meta">${escapeHtml(template.category)}</div>
                        </div>
                        <div class="meta">${escapeHtml(ctx.collection_date)}<br/>${escapeHtml(ctx.collection_time)}</div>
                    </div>
                    <div class="patient">
                        <div class="card"><div class="label">Patient</div>${escapeHtml(ctx.patient_name)}<div class="meta">UHID: ${escapeHtml(ctx.patient_uhid)}</div></div>
                        <div class="card"><div class="label">Age/Gender</div>${escapeHtml(ctx.patient_age)} / ${escapeHtml(ctx.patient_gender)}<div class="meta">Sample Type: ${escapeHtml(ctx.sample_type)}</div></div>
                        <div class="card"><div class="label">Ordering Physician</div>${escapeHtml(ctx.ordering_physician)}</div>
                        <div class="card"><div class="label">Lab Technician</div>${escapeHtml(ctx.lab_technician)}</div>
                        <div class="card" style="grid-column: span 2;"><div class="label">Diagnosis</div>${escapeHtml(ctx.diagnosis)}</div>
                    </div>
                    <div style="margin-top:14px;">
                        ${sectionHtml}
                    </div>
                </body>
            </html>
        `;
    };

    const handlePrintPreview = (template: LabTemplate) => {
        const html = buildTemplatePreviewHtml(template);
        const win = window.open('', '_blank', 'width=900,height=700');
        if (!win) return;
        win.document.write(html);
        win.document.close();
        win.focus();
        win.print();
    };
    const handleDownloadPreview = (template: LabTemplate) => {
        downloadBlobContent(
            buildTemplatePreviewHtml(template),
            'text/html;charset=utf-8',
            `${sanitizeDownloadName(`${template.testName || 'lab-note'}_template_preview`)}.html`
        );
    };
    const resolvePreviewTemplate = (template?: LabTemplate | null) => template || selectedTemplate || visibleTemplates[0] || null;
    const openReportPreview = (template?: LabTemplate | null) => {
        const targetTemplate = resolvePreviewTemplate(template);
        if (!targetTemplate) {
            addToast('Select or create a template to preview', 'error');
            return;
        }
        if (!selectedTemplateId || selectedTemplateId !== targetTemplate.id) {
            setSelectedTemplateId(targetTemplate.id);
        }
        setPreviewTemplate(targetTemplate);
    };
    const previewContext = withPreviewDefaults(noteContext);
    const buildPreviewPatient = (template: LabTemplate) => ({
        id: `PREVIEW-PAT-${template.id}`,
        uhid: previewContext.patient_uhid || 'P0000002',
        name: previewContext.patient_name || 'Preview Patient',
        age: Number(previewContext.patient_age || 32),
        gender: (previewContext.patient_gender === 'F' ? 'F' : 'M') as 'M' | 'F',
        phone: '09441267440',
        bloodGroup: '',
        ward: '',
        bed: '',
        admitDate: previewContext.collection_date || new Date().toISOString().split('T')[0],
        doctor: previewContext.ordering_physician || 'Doctor Pending',
        diagnosis: previewContext.diagnosis || 'Routine health screening',
        status: 'outpatient' as const,
        vitals: { bp: '', pulse: '', temp: '', spo2: '' }
    });
    const buildPreviewOrder = (template: LabTemplate) => ({
        id: `PREVIEW-${template.id}`,
        patientUhid: previewContext.patient_uhid || 'P0000002',
        doctorId: previewContext.ordering_physician || 'Doctor Pending',
        testName: template.testName,
        category: template.category,
        date: previewContext.collection_date || new Date().toISOString().split('T')[0],
        orderedAt: previewContext.collection_time || '09:30',
        urgency: 'routine' as const,
        status: 'completed' as const,
        price: 0,
        billingStatus: 'waived' as const,
        orderNo: `TPL-${template.id.slice(-6).toUpperCase()}`,
        accessionNo: 'PREVIEW',
        templateId: template.id,
        templateName: template.testName,
        templateVersion: template.version,
        resultStructuredData: JSON.stringify({
            schemaVersion: 1,
            orderId: `PREVIEW-${template.id}`,
            patientUhid: previewContext.patient_uhid || 'P0000002',
            templateId: template.id,
            templateName: template.testName,
            rows: [],
            templateSections: buildLabReportTemplateSections(template, previewContext),
            interpretation: '',
            notes: '',
            enteredAt: new Date().toISOString(),
            enteredBy: currentUserName
        })
    });

    return (
        <div className="space-y-6 pb-24 animate-fade-in">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-visible">
                <div className="px-6 py-5 border-b border-slate-200/70 bg-[linear-gradient(115deg,_rgba(16,185,129,0.16),_rgba(59,130,246,0.12),_rgba(236,72,153,0.08))]">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                        <div>
                            <h1 className="font-black text-text-main text-xl">{serviceLabels.labTemplate} Studio</h1>
                            <p className="text-xs text-text-muted">Build, organize, and reuse standardized {serviceLabels.labReport} formats by specialty.</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-2 bg-white/70 border border-white/70 rounded-xl px-3 py-2 text-xs text-slate-500">
                                <span className="material-icons-outlined text-base text-emerald-500">library_books</span>
                                {templateLibrary.length} Templates
                            </div>
                            <div className="flex items-center gap-2 bg-white/70 border border-white/70 rounded-xl px-3 py-2 text-xs text-slate-500">
                                <span className="material-icons-outlined text-base text-amber-500">star</span>
                                {favorites.length} Favorites
                            </div>
                            <div className="flex items-center gap-2 bg-white/70 border border-white/70 rounded-xl px-3 py-2 text-xs text-slate-500">
                                <span className="material-icons-outlined text-base text-violet-500">verified_user</span>
                                Role: {currentRole || 'No role'}
                            </div>
                            <div className="flex items-center gap-2 bg-white/70 border border-white/70 rounded-xl px-3 py-2 text-xs text-slate-500">
                                <span className="material-icons-outlined text-base text-blue-500">history</span>
                                {recent.length} Recent
                            </div>
                            <button
                                onClick={() => navigate('/labs')}
                                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white/70 text-slate-700 text-sm font-semibold hover:bg-white transition-all"
                            >
                                Back to {serviceLabels.labs}
                            </button>
                        </div>
                    </div>
                </div>
                <div className="p-4">
                    <div className="flex items-center gap-3 flex-wrap">
                        <div className="text-xs font-bold text-slate-500 uppercase tracking-widest">Browse by Category</div>
                        <FormSearchSelect
                            placeholder="Search category"
                            value={categoryFilter}
                            onSelectValue={(val) => handleCategorySelect(val)}
                            allowCustom={false}
                            hideClear
                            showAllOnOpen
                            options={categories.map(cat => ({ value: cat.category, label: `${cat.category} (${cat.count})` }))}
                            icon="category"
                            className="max-w-sm"
                        />
                    </div>
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-2">
                        {categories.map(cat => {
                            const isOpen = expandedCategory === cat.category;
                            const templatesForCategory = categoryTemplates[cat.category] || [];
                            return (
                                <div key={cat.category} className="relative">
                                    <button
                                        onClick={() => {
                                            if (isOpen) {
                                                setExpandedCategory(null);
                                                setCategoryFilter(cat.category);
                                                scrollToTemplateBuilder();
                                                return;
                                            }
                                            handleCategorySelect(cat.category);
                                        }}
                                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-all ${
                                            categoryFilter === cat.category
                                                ? 'bg-blue-50 text-blue-700 border border-blue-100'
                                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                                        }`}
                                    >
                                        <span>{cat.category}</span>
                                        <span className="text-[10px] font-black uppercase">{cat.count}</span>
                                    </button>
                                    {isOpen && (
                                        <div className="absolute left-0 top-full mt-2 w-full min-w-[240px] bg-white border border-slate-200 rounded-xl shadow-xl z-[1200] overflow-hidden">
                                            <div className="max-h-64 overflow-y-auto p-1">
                                                {templatesForCategory.length === 0 && (
                                                    <div className="px-4 py-3 text-xs text-slate-500">
                                                        No templates yet for this category.
                                                    </div>
                                                )}
                                                {templatesForCategory.map(template => (
                                                    <div
                                                        key={template.id}
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => {
                                                            selectTemplate(template, { scroll: true });
                                                            setExpandedCategory(null);
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                selectTemplate(template, { scroll: true });
                                                                setExpandedCategory(null);
                                                            }
                                                        }}
                                                        className={`w-full px-3 py-2.5 text-left rounded-lg transition-all flex items-center justify-between gap-3 cursor-pointer text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                                                            selectedTemplateId === template.id
                                                                ? 'bg-primary-light text-primary font-bold'
                                                                : 'text-slate-700 hover:bg-primary-light/60 hover:text-primary hover:font-semibold'
                                                        }`}
                                                    >
                                                        <div className="min-w-0 flex-1 truncate">{template.testName}</div>
                                                        <div className="flex items-center gap-2">
                                                            {selectedTemplateId === template.id && (
                                                                <span className="material-icons-outlined text-sm text-primary">check</span>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    dispatch({ type: 'TOGGLE_LAB_TEMPLATE_FAVORITE', payload: { templateId: template.id } });
                                                                }}
                                                                className={`p-1 rounded-md transition-all ${
                                                                    favorites.includes(template.id)
                                                                        ? 'text-amber-500'
                                                                        : 'text-slate-300 hover:text-amber-500'
                                                                }`}
                                                            >
                                                                <span className="material-icons-outlined text-[16px]">
                                                                    {favorites.includes(template.id) ? 'star' : 'star_border'}
                                                                </span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Saved Templates</p>
                        <h2 className="text-base font-bold text-slate-800">Template Shelf</h2>
                    </div>
                    <p className="text-xs text-slate-500">
                        {categoryFilter ? `Showing ${normalizeCategory(categoryFilter)} templates` : 'Showing all templates'}
                    </p>
                </div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {visibleTemplates.slice(0, 9).map(template => {
                        const isSelected = selectedTemplateId === template.id;
                        return (
                            <div
                                key={`saved-${template.id}`}
                                role="button"
                                tabIndex={0}
                                onClick={() => selectTemplate(template, { scroll: true })}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        selectTemplate(template, { scroll: true });
                                    }
                                }}
                                className={`text-left rounded-xl border px-3 py-2.5 transition-all cursor-pointer ${
                                    isSelected
                                        ? 'border-primary bg-primary-light/80'
                                        : 'border-slate-200 hover:border-primary/40 hover:bg-primary-light/40'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-sm font-semibold text-slate-800 truncate">{template.testName}</p>
                                    <span className={`text-[10px] font-black uppercase ${template.status === 'active' ? 'text-emerald-600' : 'text-amber-600'}`}>
                                        {template.status.replace('_', ' ')}
                                    </span>
                                </div>
                                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                                    <span>{template.category}</span>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openReportPreview(template);
                                            }}
                                            className="rounded-md border border-accent/30 px-2 py-1 text-[10px] font-black uppercase text-accent hover:bg-accent-light"
                                        >
                                            Preview
                                        </button>
                                        <span>{template.usageCount || 0} uses</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div className="space-y-4">
                    <div ref={templateBuilderRef} className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm min-h-[calc(100vh-320px)] flex flex-col">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Template Builder</p>
                                <h2 className="text-lg font-bold text-slate-800 mt-1">Structured Editor</h2>
                                <p className="text-[11px] text-slate-500 mt-1">Create -&gt; Build Sections -&gt; Preview -&gt; Save</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => openReportPreview()}
                                    disabled={visibleTemplates.length === 0}
                                    className="text-[11px] font-black uppercase text-accent border border-accent/30 px-3 py-1.5 rounded-lg hover:bg-accent-light transition-all disabled:opacity-50"
                                >
                                    Preview
                                </button>
                                <button
                                    onClick={handleSaveTemplate}
                                    disabled={!selectedTemplate || !rolePolicy.edit}
                                    className="text-[11px] font-black uppercase text-white bg-primary px-3 py-1.5 rounded-lg hover:bg-primary-dark transition-all disabled:opacity-50"
                                >
                                    Save
                                </button>
                                <button
                                    onClick={() => {
                                        if (!selectedTemplate) return;
                                        setAutoSyncNote(true);
                                        setNoteText(buildNoteText(selectedTemplate, noteContext));
                                        setShowNoteModal(true);
                                    }}
                                    disabled={!selectedTemplate}
                                    className="text-[11px] font-black uppercase text-white bg-slate-900 px-3 py-1.5 rounded-lg hover:bg-slate-800 transition-all disabled:opacity-50"
                                >
                                    Next
                                </button>
                            </div>
                        </div>

                        {!selectedTemplate && (
                            <div className="mt-6 space-y-4">
                                <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
                                    <div className="bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-6 space-y-4">
                                        <p className="text-sm font-semibold text-slate-700">Create a New Template</p>
                                        <p className="text-xs text-slate-500 mt-2">Start with a test name, choose the category, then build sections.</p>
                                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <FormInput
                                                placeholder="Test name"
                                                value={newTestName}
                                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewTestName(e.target.value)}
                                            />
                                            <FormSearchSelect
                                                placeholder="Select category"
                                                value={newCategory}
                                                onSelectValue={(val) => { setNewCategory(val); setNewCategoryError(false); }}
                                                allowCustom={false}
                                                hideClear
                                                showAllOnOpen
                                                error={newCategoryError}
                                                options={[...new Set(LAB_TEMPLATE_CATALOG.map(t => normalizeCategory(t.category)))].map(cat => ({ value: cat, label: cat })).concat([{ value: 'Custom', label: 'Custom' }])}
                                                icon="category"
                                            />
                                            {newCategoryError && (
                                                <span className="text-[11px] text-red-500 font-semibold md:col-span-2">Select a category to continue.</span>
                                            )}
                                        </div>
                                        <button
                                            onClick={createNewTemplate}
                                            disabled={!rolePolicy.create}
                                            type="button" aria-label="Create Template" title="Create Template" className="mt-4 h-10 w-10 rounded-xl bg-primary text-white inline-flex items-center justify-center hover:bg-primary-dark transition-all"
                                        >
                                            <span className="material-icons-outlined text-lg">add_circle</span>
                                        </button>
                                    </div>
                                    <div className="bg-white border border-slate-100 rounded-2xl p-6 space-y-4">
                                        <p className="text-sm font-semibold text-slate-700">Build from Existing</p>
                                        <p className="text-xs text-slate-500 mt-2">Pick a template from the category browse to edit or duplicate.</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {selectedTemplate && (
                            <div className="mt-4 space-y-5">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <FormField label="Test Name" required>
                                        <FormInput
                                            placeholder="e.g. Lipid Profile"
                                            value={selectedTemplate.testName}
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTemplateField({ testName: e.target.value })}
                                        />
                                    </FormField>
                                    <FormField label="Category">
                                    <FormSearchSelect
                                        placeholder="Select category"
                                        value={normalizeCategory(selectedTemplate.category)}
                                        onSelectValue={(val) => {
                                            updateTemplateField({ category: normalizeCategory(val) });
                                            if (selectedTemplate) addRequiredSectionsForCategory({ ...selectedTemplate, category: normalizeCategory(val) });
                                        }}
                                        allowCustom={false}
                                        hideClear
                                        options={[...new Set(LAB_TEMPLATE_CATALOG.map(t => normalizeCategory(t.category)))].map(cat => ({ value: cat, label: cat })).concat([{ value: 'Custom', label: 'Custom' }])}
                                        icon="category"
                                    />
                                    </FormField>
                                    <FormField label="Report Type">
                                        <FormSearchSelect
                                            placeholder="Select report type"
                                            value={selectedTemplate.reportType}
                                            onSelectValue={(val) => updateTemplateField({ reportType: val as LabTemplate['reportType'] })}
                                            allowCustom={false}
                                            hideClear
                                            showAllOnOpen
                                            options={LAB_TEMPLATE_REPORT_TYPES.map(r => ({ value: r.value, label: r.label }))}
                                            icon="description"
                                        />
                                    </FormField>
                                    <FormField label="Status">
                                        <FormSearchSelect
                                            placeholder="Select status"
                                            value={selectedTemplate.status}
                                            onSelectValue={(val) => updateTemplateField({ status: val as LabTemplate['status'] })}
                                            allowCustom={false}
                                            hideClear
                                            showAllOnOpen
                                            options={LAB_TEMPLATE_STATUS_OPTIONS.map(r => ({ value: r.value, label: r.label }))}
                                            icon="rule"
                                        />
                                    </FormField>
                                    <FormField label="Aliases (comma separated)">
                                        <FormInput
                                            placeholder="lap appy, appendicectomy"
                                            value={(selectedTemplate.aliases || []).join(', ')}
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                                const aliases = e.target.value.split(',').map(a => a.trim()).filter(Boolean);
                                                updateTemplateField({ aliases });
                                            }}
                                        />
                                    </FormField>
                                    <FormField label="Usage">
                                        <FormInput
                                            value={`${selectedTemplate.usageCount || 0} uses`}
                                            readOnly
                                            className="bg-gray-50 cursor-not-allowed"
                                        />
                                    </FormField>
                                    <FormField label="Department">
                                        <FormInput
                                            value={selectedTemplate.department || ''}
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTemplateField({ department: e.target.value })}
                                        />
                                    </FormField>
                                    <FormField label="Effective From">
                                        <FormInput
                                            type="date"
                                            value={selectedTemplate.effectiveFrom || ''}
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTemplateField({ effectiveFrom: e.target.value })}
                                        />
                                    </FormField>
                                    <FormField label="Effective To">
                                        <FormInput
                                            type="date"
                                            value={selectedTemplate.effectiveTo || ''}
                                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTemplateField({ effectiveTo: e.target.value })}
                                        />
                                    </FormField>
                                    <FormField label="Approved By">
                                        <FormInput value={selectedTemplate.approvedBy || 'Pending'} readOnly className="bg-gray-50 cursor-not-allowed" />
                                    </FormField>
                                </div>

                                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Preview Data (Patient + Sample)</p>
                                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                                        <FormInput placeholder="Patient Name" value={noteContext.patient_name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_name: e.target.value })} />
                                        <FormInput placeholder="UHID" value={noteContext.patient_uhid} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_uhid: e.target.value })} />
                                        <FormInput placeholder="Age" value={noteContext.patient_age} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_age: e.target.value })} />
                                        <FormInput placeholder="Gender" value={noteContext.patient_gender} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_gender: e.target.value })} />
                                        <FormInput placeholder="Ordering Physician" value={noteContext.ordering_physician} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, ordering_physician: e.target.value })} />
                                        <FormInput placeholder="Lab Technician" value={noteContext.lab_technician} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, lab_technician: e.target.value })} />
                                        <FormInput placeholder="Sample Type" value={noteContext.sample_type} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, sample_type: e.target.value })} />
                                        <FormInput type="date" value={noteContext.collection_date} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, collection_date: e.target.value })} />
                                        <FormInput placeholder="Collection Time" value={noteContext.collection_time} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, collection_time: e.target.value })} />
                                        <FormInput placeholder="Diagnosis" value={noteContext.diagnosis} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, diagnosis: e.target.value })} />
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {selectedTemplate.sections.map((section, idx) => (
                                        <div
                                            key={section.id}
                                            className={`space-y-3 border rounded-xl p-3 ${
                                                section.required && (
                                                    !section.label.trim() || (
                                                        section.type === 'table'
                                                            ? ensureTableShape(section).columns.some(col => !col.trim())
                                                            : !section.value.trim()
                                                    )
                                                )
                                                    ? 'border-rose-200 bg-rose-50/40'
                                                    : sectionFocus === idx
                                                        ? 'border-blue-200 bg-blue-50/40'
                                                        : 'border-slate-100 bg-white'
                                            }`}
                                        >
                                            <div className="rounded-xl border border-primary/25 bg-primary-light/80 p-3 space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-primary">Section Header</p>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            onClick={() => updateSection(idx, 'required', !section.required)}
                                                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase ${section.required ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'} transition-all`}
                                                        >
                                                            {section.required ? 'Required' : 'Optional'}
                                                        </button>
                                                        <button
                                                            onClick={() => removeSection(idx)}
                                                            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-500 hover:border-red-200 transition-all"
                                                            title="Delete section"
                                                        >
                                                            <span className="material-icons-outlined text-sm">delete</span>
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                    <FormInput
                                                        placeholder="Section title"
                                                        value={section.label}
                                                        onFocus={() => setSectionFocus(idx)}
                                                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateSection(idx, 'label', e.target.value)}
                                                    />
                                                    <FormSearchSelect
                                                        placeholder="Type"
                                                        value={section.type === 'text' ? 'textarea' : section.type}
                                                        onSelectValue={(val) => updateSectionType(idx, val as TemplateSectionType)}
                                                        allowCustom={false}
                                                        hideClear
                                                        showAllOnOpen
                                                        options={[
                                                            { value: 'textarea', label: 'Paragraph' },
                                                            { value: 'list', label: 'List' },
                                                            { value: 'table', label: 'Table Grid' }
                                                        ]}
                                                        icon="schema"
                                                        className="w-full border-primary/30 bg-primary-light/50"
                                                    />
                                                </div>
                                            </div>
                                            <div className="relative">
                                                {section.type === 'table' ? (
                                                    <div className="space-y-3 border border-slate-200 rounded-xl p-3 bg-slate-50">
                                                        <div className="flex items-center justify-between">
                                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Table Designer</p>
                                                            <button
                                                                type="button"
                                                                onClick={() => addTableColumn(idx)}
                                                                className="text-xs font-semibold text-primary hover:underline"
                                                            >
                                                                + Column
                                                            </button>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <div className="rounded-lg border border-primary/25 bg-primary-light px-2 py-1.5">
                                                                <p className="text-[10px] uppercase tracking-widest text-primary font-bold">Header Row (Visible to user)</p>
                                                            </div>
                                                            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, ensureTableShape(section).columns.length)}, minmax(120px,1fr))` }}>
                                                                {ensureTableShape(section).columns.map((column, cIdx) => (
                                                                    <div key={`${section.id}-col-${cIdx}`} className="flex items-center gap-1 rounded-lg border border-primary/20 bg-white p-1">
                                                                        <div className="flex-1 min-w-0">
                                                                            <FormInput
                                                                                value={column}
                                                                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTableColumn(idx, cIdx, e.target.value)}
                                                                                placeholder={`Header ${cIdx + 1}`}
                                                                                className="bg-primary-light/70 border-primary/30 text-primary font-semibold"
                                                                            />
                                                                        </div>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => removeTableColumn(idx, cIdx)}
                                                                            className="p-2 rounded border border-slate-200 text-slate-400 hover:text-red-500"
                                                                            title="Remove column"
                                                                        >
                                                                            <span className="material-icons-outlined text-sm">close</span>
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <div className="flex items-center justify-between">
                                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Rows</p>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => addTableRow(idx)}
                                                                    className="text-xs font-semibold text-primary hover:underline"
                                                                >
                                                                    + Row
                                                                </button>
                                                            </div>
                                                            <div className="space-y-2">
                                                                {ensureTableShape(section).rows.map((row, rIdx) => (
                                                                    <div key={`${section.id}-row-${rIdx}`} className="flex items-start gap-2">
                                                                        <div className="grid gap-2 flex-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, ensureTableShape(section).columns.length)}, minmax(120px,1fr))` }}>
                                                                            {row.map((cell, cIdx) => (
                                                                                <FormInput
                                                                                    key={`${section.id}-cell-${rIdx}-${cIdx}`}
                                                                                    value={cell}
                                                                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateTableCell(idx, rIdx, cIdx, e.target.value)}
                                                                                    placeholder="Cell value"
                                                                                />
                                                                            ))}
                                                                        </div>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => removeTableRow(idx, rIdx)}
                                                                            className="p-2 rounded border border-slate-200 text-slate-400 hover:text-red-500"
                                                                            title="Remove row"
                                                                        >
                                                                            <span className="material-icons-outlined text-sm">delete</span>
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : section.type === 'doc' ? (
                                                    <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50">
                                                        <div className="flex flex-wrap gap-2">
                                                            <button type="button" onClick={() => appendDocSnippet(idx, '# Heading')} className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white">H1</button>
                                                            <button type="button" onClick={() => appendDocSnippet(idx, '## Subheading')} className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white">H2</button>
                                                            <button type="button" onClick={() => appendDocSnippet(idx, '- Bullet item')} className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white">Bullet</button>
                                                            <button type="button" onClick={() => appendDocSnippet(idx, '| Parameter | Value |\n| --- | --- |\n|  |  |')} className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white">Table</button>
                                                            <button type="button" onClick={() => appendDocSnippet(idx, 'Interpretation: ')} className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-white">Interpretation</button>
                                                        </div>
                                                        <FormTextarea
                                                            rows={10}
                                                            placeholder="Write a doc-style report section using headings, bullets, and markdown table syntax."
                                                            value={section.value}
                                                            onFocus={() => setSectionFocus(idx)}
                                                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateSection(idx, 'value', e.target.value)}
                                                        />
                                                        <div className="text-[10px] text-slate-500">
                                                            Supports: `# Heading`, `## Subheading`, `- bullets`, and table lines like `| col | col |`.
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <FormTextarea
                                                            rows={8}
                                                            placeholder="Section content"
                                                            value={section.type === 'list' && !section.value ? '- ' : section.value}
                                                            onFocus={() => setSectionFocus(idx)}
                                                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateSection(idx, 'value', e.target.value)}
                                                            onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
                                                                if (section.type !== 'list') return;
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    const target = e.currentTarget;
                                                                    const start = target.selectionStart ?? target.value.length;
                                                                    const end = target.selectionEnd ?? target.value.length;
                                                                    const insert = '\n- ';
                                                                    const next = `${target.value.slice(0, start)}${insert}${target.value.slice(end)}`;
                                                                    updateSection(idx, 'value', next);
                                                                    requestAnimationFrame(() => {
                                                                        const pos = start + insert.length;
                                                                        target.selectionStart = pos;
                                                                        target.selectionEnd = pos;
                                                                    });
                                                                }
                                                            }}
                                                        />
                                                        <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
                                                            <button
                                                                type="button"
                                                                title={listeningSectionId === section.id ? 'Stop voice input' : 'Start voice input'}
                                                                onClick={() => {
                                                                    if (!rolePolicy.edit) {
                                                                        addToast('You do not have permission to edit templates', 'error');
                                                                        return;
                                                                    }
                                                                    toggleVoiceInput(section.id, section.value);
                                                                }}
                                                                disabled={!rolePolicy.edit}
                                                                className={`p-2 rounded-lg border transition-all ${
                                                                    listeningSectionId === section.id
                                                                        ? 'text-emerald-600 border-emerald-200 bg-emerald-50 shadow-sm'
                                                                        : 'bg-white text-slate-400 border-slate-200 hover:text-emerald-600'
                                                                } ${listeningSectionId === section.id && voicePhase === 'speaking' ? 'animate-pulse' : ''} ${!rolePolicy.edit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                <span className="material-icons-outlined text-[18px]">
                                                                    {listeningSectionId === section.id ? 'mic' : 'mic_none'}
                                                                </span>
                                                            </button>
                                                            {listeningSectionId === section.id && (
                                                                <div className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                                                    voicePhase === 'speaking'
                                                                        ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                                                                        : voicePhase === 'processing'
                                                                            ? 'bg-amber-100 text-amber-700 border-amber-200'
                                                                            : 'bg-blue-100 text-blue-700 border-blue-200'
                                                                }`}>
                                                                    {voicePhase === 'speaking' ? 'Hearing you...' : voicePhase === 'processing' ? 'Processing...' : 'Listening...'}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                    <div className="sticky bottom-0 pt-2 bg-white">
                                        <button
                                            onClick={addSection}
                                            className="w-full px-4 py-2.5 rounded-xl border border-dashed border-slate-300 text-slate-600 text-xs font-bold uppercase tracking-widest hover:bg-slate-50 transition-all"
                                        >
                                            Add Section
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Workflow Routing</p>
                                        <div className="mt-3 text-sm text-slate-600 space-y-1">
                                            <p>1. Submit for Review</p>
                                            <p>2. Approve & Publish</p>
                  <p>3. Linked patient results route to doctor insights and patient portfolio</p>
                                        </div>
                                        <div className="mt-4 flex flex-wrap items-center gap-2">
                                            <button
                                                onClick={() => openReportPreview()}
                                                disabled={visibleTemplates.length === 0}
                                                className="px-3 py-1.5 rounded-lg border border-accent/30 text-accent text-xs font-black uppercase tracking-wide hover:bg-accent-light disabled:opacity-50"
                                            >
                                                Quick Preview
                                            </button>
                                            <button
                                                onClick={() => selectedTemplate && handlePrintPreview(selectedTemplate)}
                                                disabled={!selectedTemplate}
                                                className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-black uppercase tracking-wide hover:bg-slate-100 disabled:opacity-50"
                                            >
                                                Print Preview
                                            </button>
                                        </div>
                                    </div>
                                    <div className="bg-white border border-slate-100 rounded-2xl p-4">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Actions</p>
                                        <div className="mt-3 space-y-3">
                                            <button
                                                onClick={handleSubmitForReview}
                                                disabled={!rolePolicy.edit || selectedTemplate.status === 'in_review'}
                                                className="w-full px-4 py-2.5 rounded-xl border border-accent/40 text-accent text-sm font-semibold hover:bg-accent-light transition-all disabled:opacity-50"
                                            >
                                                Submit For Review
                                            </button>
                                            {hasLinkedWorkflowOrder ? (
                                                <button
                                                    onClick={handlePublishLinkedResult}
                                                    disabled={!rolePolicy.edit}
                                                    className="w-full px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-all disabled:opacity-50"
                                                >
                                                    Publish Result & Deliver
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={handleApproveAndPublish}
                                                    disabled={!rolePolicy.approve || selectedTemplate.status === 'active'}
                                                    className="w-full px-4 py-2.5 rounded-xl border border-primary/40 text-primary text-sm font-semibold hover:bg-primary-light transition-all disabled:opacity-50"
                                                >
                                                    Approve & Publish
                                                </button>
                                            )}
                                        </div>
                                        <div className="mt-4 text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-3">
                                            Template deletion is managed from template administration screens, not from this workflow editor.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
            </div>

            {previewTemplate && (
                <PrintPreviewFrame
                    title={`Preview: ${previewTemplate.testName}`}
                    onClose={() => setPreviewTemplate(null)}
                    onDownloadPdf={() => window.print()}
                    downloadFileName={`${sanitizeDownloadName(`${previewTemplate.testName || 'lab-template'}_report_preview`)}.html`}
                >
                    <PrintableLabReport
                        order={buildPreviewOrder(previewTemplate)}
                        patient={buildPreviewPatient(previewTemplate)}
                        doctorName={previewContext.ordering_physician || 'Doctor Pending'}
                    />
                </PrintPreviewFrame>
            )}

            {false && (() => {
                const previewTemplate = (selectedTemplate || visibleTemplates[0]) as LabTemplate;
                return (
                <Modal
                    open={!!previewTemplate}
                    onClose={() => setPreviewTemplate(null)}
                    title={`Preview: ${previewTemplate.testName}`}
                    size="lg"
                >
                    <div className="space-y-5">
                        {(() => {
                            const previewContext = withPreviewDefaults(noteContext);
                            return (
                                <>
                                    <div className="rounded-2xl border border-slate-200 bg-[linear-gradient(130deg,_#0f172a,_#1e3a8a)] text-white p-5">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[11px] uppercase tracking-widest text-slate-300">Preview Template</p>
                                                <h3 className="text-lg font-black">{previewTemplate.testName}</h3>
                                                <p className="text-xs text-slate-300 mt-1">
                                                    {previewTemplate.category} • {previewTemplate.reportType.replace('-', ' ')}
                                                </p>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-[11px] uppercase tracking-widest text-slate-300">ACT Acronym</p>
                                                <p className="text-sm font-semibold">Assessment · Clinical Context · Template</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                        <div className="rounded-xl border border-rose-100 bg-rose-50 p-3">
                                            <p className="text-[11px] font-black uppercase tracking-widest text-rose-600">A • Assessment</p>
                                            <p className="text-sm text-slate-700 mt-2">{previewContext.diagnosis || '-'}</p>
                                            <p className="text-xs text-slate-500 mt-2">Status: {previewTemplate.status.replace('_', ' ')}</p>
                                        </div>
                                        <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
                                            <p className="text-[11px] font-black uppercase tracking-widest text-blue-600">C • Clinical Context</p>
                                            <p className="text-sm text-slate-700 mt-2">
                                                {previewContext.patient_name} ({previewContext.patient_age}/{previewContext.patient_gender})
                                            </p>
                                            <p className="text-xs text-slate-500 mt-2">UHID: {previewContext.patient_uhid || '-'}</p>
                                        </div>
                                        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3">
                                            <p className="text-[11px] font-black uppercase tracking-widest text-emerald-600">T • Template</p>
                                            <p className="text-sm text-slate-700 mt-2">{previewTemplate.department || previewTemplate.category}</p>
                                            <p className="text-xs text-slate-500 mt-2">Effective: {previewTemplate.effectiveFrom || '-'}</p>
                                        </div>
                                    </div>

                                    <div className="bg-white border border-slate-100 rounded-2xl p-4">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Patient Details</p>
                                        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                                            <div className="border border-slate-100 rounded-xl p-3 bg-slate-50">
                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Patient</p>
                                                <p className="text-lg font-semibold text-slate-800">{previewContext.patient_name}</p>
                                                <p className="text-sm text-slate-500">UHID: {previewContext.patient_uhid}</p>
                                            </div>
                                            <div className="border border-slate-100 rounded-xl p-3 bg-slate-50">
                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Age / Gender</p>
                                                <p className="text-lg font-semibold text-slate-800">{previewContext.patient_age} / {previewContext.patient_gender}</p>
                                                <p className="text-sm text-slate-500">Sample Type: {previewContext.sample_type}</p>
                                            </div>
                                            <div className="border border-slate-100 rounded-xl p-3 bg-slate-50">
                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Ordering Physician</p>
                                                <p className="text-lg font-semibold text-slate-800">{previewContext.ordering_physician}</p>
                                            </div>
                                            <div className="border border-slate-100 rounded-xl p-3 bg-slate-50">
                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Lab Technician</p>
                                                <p className="text-lg font-semibold text-slate-800">{previewContext.lab_technician}</p>
                                            </div>
                                            <div className="border border-slate-100 rounded-xl p-3 bg-slate-50 md:col-span-2">
                                                <p className="text-[10px] uppercase tracking-widest text-slate-400">Diagnosis</p>
                                                <p className="text-base text-slate-800">{previewContext.diagnosis}</p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-white border border-slate-100 rounded-2xl p-4">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Lab Notes</p>
                                        <div className="mt-3 space-y-3">
                                            {previewTemplate.sections.map((section) => (
                                                <div key={section.id} className="flex items-start gap-3 border border-slate-100 rounded-xl p-3">
                                                    <div className="w-2 h-2 rounded-full bg-primary mt-2" />
                                                    <div className="flex-1">
                                                        <p className="text-xs uppercase tracking-widest text-slate-400">{section.label}</p>
                                                        {section.type === 'table' ? (
                                                            <div className="mt-2 overflow-x-auto">
                                                                <table className="table-unified min-w-full border border-slate-200 rounded-lg text-sm">
                                                                    <thead className="bg-primary-light">
                                                                        <tr>
                                                                            {ensureTableShape(section).columns.map((col, idx) => (
                                                                                <th key={`${section.id}-h-${idx}`} className="px-2 py-1.5 text-left text-[10px] uppercase tracking-widest text-primary border-b border-primary/30">
                                                                                    {withPreviewTokens(col || `Header ${idx + 1}`, previewContext)}
                                                                                </th>
                                                                            ))}
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody>
                                                                        {ensureTableShape(section).rows.map((row, rowIdx) => (
                                                                            <tr key={`${section.id}-r-${rowIdx}`} className="border-b last:border-0 border-slate-100">
                                                                                {row.map((cell, cellIdx) => (
                                                                                    <td key={`${section.id}-c-${rowIdx}-${cellIdx}`} className="px-2 py-1.5 text-slate-800">
                                                                                        {withPreviewTokens(cell || '', previewContext) || '-'}
                                                                                    </td>
                                                                                ))}
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        ) : section.type === 'doc' ? (
                                                            <div
                                                                className="mt-2 prose prose-sm max-w-none text-slate-800"
                                                                dangerouslySetInnerHTML={{
                                                                    __html: renderDocLikeHtml(withPreviewTokens(section.value, previewContext))
                                                                }}
                                                            />
                                                        ) : section.type === 'list' ? (
                                                            <ul className="mt-2 ml-5 list-disc text-sm text-slate-800">
                                                                {splitListItems(withPreviewTokens(section.value, previewContext)).length > 0
                                                                    ? splitListItems(withPreviewTokens(section.value, previewContext)).map((item, i) => (
                                                                        <li key={`${section.id}-${i}`} className="leading-relaxed">{item}</li>
                                                                    ))
                                                                    : <li className="text-slate-400">-</li>}
                                                            </ul>
                                                        ) : section.type === 'textarea' ? (
                                                            <p className="text-sm text-slate-800 leading-relaxed mt-2">
                                                                {withPreviewTokens(section.value, previewContext) || '-'}
                                                            </p>
                                                        ) : (
                                                            <p className="text-sm font-medium text-slate-800 mt-2">
                                                                {withPreviewTokens(section.value, previewContext) || '-'}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="flex justify-end gap-2">
                                        <button
                                            onClick={() => handleDownloadPreview(previewTemplate)}
                                            className="px-4 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100 transition-all"
                                        >
                                            Download
                                        </button>
                                        <button
                                            onClick={() => handlePrintPreview(previewTemplate)}
                                            className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-gray-50 transition-all"
                                        >
                                            Print
                                        </button>
                                    </div>
                                </>
                            );
                        })()}
                    </div>
                </Modal>
                );
            })()}

            {selectedTemplate && (
                <Modal
                    open={showNoteModal}
                    onClose={() => { setShowNoteModal(false); setAutoSyncNote(true); }}
                    title={`Lab Notes: ${selectedTemplate.testName}`}
                    size="lg"
                >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-3">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Patient Details</p>
                            <FormInput placeholder="Patient Name" value={noteContext.patient_name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_name: e.target.value })} />
                            <FormInput placeholder="UHID" value={noteContext.patient_uhid} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_uhid: e.target.value })} />
                            <div className="grid grid-cols-2 gap-2">
                                <FormInput placeholder="Age" value={noteContext.patient_age} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_age: e.target.value })} />
                                <FormInput placeholder="Gender" value={noteContext.patient_gender} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, patient_gender: e.target.value })} />
                            </div>
                            <FormInput placeholder="Ordering Physician" value={noteContext.ordering_physician} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, ordering_physician: e.target.value })} />
                            <FormInput placeholder="Lab Technician" value={noteContext.lab_technician} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, lab_technician: e.target.value })} />
                            <div className="grid grid-cols-2 gap-2">
                                <FormInput placeholder="Sample Type" value={noteContext.sample_type} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, sample_type: e.target.value })} />
                                <FormInput type="date" value={noteContext.collection_date} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, collection_date: e.target.value })} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <FormInput placeholder="Collection Time" value={noteContext.collection_time} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, collection_time: e.target.value })} />
                                <FormInput placeholder="Diagnosis" value={noteContext.diagnosis} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNoteContext({ ...noteContext, diagnosis: e.target.value })} />
                            </div>
                        </div>
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Lab Notes Editor</p>
                                <button
                                    onClick={() => { setAutoSyncNote(true); setNoteText(buildNoteText(selectedTemplate, noteContext)); }}
                                    className="text-[10px] font-black uppercase text-blue-600"
                                >
                                    Reset to Template
                                </button>
                            </div>
                            <FormTextarea
                                rows={14}
                                value={noteText}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                                    setNoteText(e.target.value);
                                    setAutoSyncNote(false);
                                }}
                            />
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

















