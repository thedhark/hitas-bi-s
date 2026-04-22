export type TemplateSection = { label: string; value: string };

export type TemplateSectionType = 'text' | 'textarea' | 'list' | 'table' | 'doc';

export type LabTemplateTable = {
    columns: string[];
    rows: string[][];
};

export type LabTemplateSection = {
    id: string;
    label: string;
    type: TemplateSectionType;
    required?: boolean;
    value: string;
    table?: LabTemplateTable;
};

export type LabTemplate = {
    id: string;
    testName: string;
    category: string;
    aliases?: string[];
    sections: LabTemplateSection[];
    reportType: 'routine' | 'critical' | 'microbiology-prelim' | 'microbiology-final' | 'histopath' | 'molecular' | 'amended';
    status: 'draft' | 'in_review' | 'approved' | 'active' | 'retired';
    department?: string;
    ownershipScope?: 'hospital' | 'department';
    effectiveFrom?: string;
    effectiveTo?: string;
    approvedBy?: string;
    approvedAt?: string;
    schemaVersion?: number;
    version: number;
    updatedAt: string;
    updatedBy: string;
    usageCount: number;
    lastUsed?: string;
    source: 'catalog' | 'custom';
};

export type LabTemplateCatalogItem = {
    testName: string;
    category: string;
    aliases?: string[];
    sections: TemplateSection[];
    template: string;
    estimatedMins: string;
    lastUsed: string;
    fieldsCount: number;
};

const catalogItem = (
    testName: string,
    category: string,
    sections: TemplateSection[],
    estimatedMins: string,
    fieldsCount: number,
    aliases: string[] = [],
    lastUsed = 'Catalog'
): LabTemplateCatalogItem => ({
    testName,
    category,
    aliases,
    sections,
    template: sections.map(section => `${section.label}: ${section.value}`).join('\n'),
    estimatedMins,
    lastUsed,
    fieldsCount
});

export const LAB_TEMPLATE_CATALOG: LabTemplateCatalogItem[] = [
    catalogItem('CBC (Complete Blood Count)', 'Hematology', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA (Purple)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '12-18 mins', 8, ['CBC', 'Complete Blood Count'], '2 days ago'),
    catalogItem('ESR (Erythrocyte Sedimentation Rate)', 'Hematology', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA / Citrate' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '10-15 mins', 6, ['ESR']),
    catalogItem('Peripheral Smear Examination', 'Hematology', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA (Purple)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '6-12 hrs' }
    ], '20-30 mins', 8, ['PS', 'Peripheral Smear']),
    catalogItem('Coagulation Profile (PT/INR, aPTT)', 'Hematology', [
        { label: 'Sample Type', value: 'Citrated Plasma' },
        { label: 'Tube', value: 'Sodium Citrate (Blue)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '20-25 mins', 9, ['PT INR', 'aPTT', 'Coagulation Profile']),
    catalogItem('Blood Grouping & Rh Typing', 'Hematology', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA (Purple)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '1-2 hrs' }
    ], '8-12 mins', 6, ['Blood Group', 'ABO Rh']),
    catalogItem('LFT (Liver Function Test)', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'Yes (8 hrs preferred)' },
        { label: 'Reporting TAT', value: '6-8 hrs' }
    ], '20-30 mins', 10, ['LFT', 'Liver Function'], '5 days ago'),
    catalogItem('KFT / RFT (Kidney Function Test)', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '18-25 mins', 10, ['KFT', 'RFT', 'Renal Function']),
    catalogItem('Electrolytes (Na/K/Cl)', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '10-15 mins', 7, ['Sodium Potassium Chloride', 'Serum Electrolytes']),
    catalogItem('Blood Glucose - Fasting', 'Biochemistry', [
        { label: 'Sample Type', value: 'Fluoride Plasma' },
        { label: 'Tube', value: 'Fluoride (Grey)' },
        { label: 'Fasting Required', value: 'Yes (8-12 hrs)' },
        { label: 'Reporting TAT', value: '2-3 hrs' }
    ], '6-10 mins', 5, ['FBS', 'Fasting Blood Sugar']),
    catalogItem('Blood Glucose - Post Prandial', 'Biochemistry', [
        { label: 'Sample Type', value: 'Fluoride Plasma' },
        { label: 'Tube', value: 'Fluoride (Grey)' },
        { label: 'Fasting Required', value: '2 hrs after meal' },
        { label: 'Reporting TAT', value: '2-3 hrs' }
    ], '6-10 mins', 5, ['PPBS', 'Post Prandial Blood Sugar']),
    catalogItem('HbA1c', 'Biochemistry', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA (Purple)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '12-18 mins', 6, ['Glycated Hemoglobin', 'A1c']),
    catalogItem('Lipid Profile', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'Yes (9-12 hrs preferred)' },
        { label: 'Reporting TAT', value: '6-8 hrs' }
    ], '15-22 mins', 8, ['Cholesterol Profile']),
    catalogItem('Cardiac Enzymes (Troponin I, CK-MB)', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum / Plasma' },
        { label: 'Tube', value: 'Yellow/Green' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '1-2 hrs' }
    ], '15-20 mins', 7, ['Troponin', 'CK-MB', 'Cardiac Markers']),
    catalogItem('Serum Amylase & Lipase', 'Biochemistry', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '12-18 mins', 6, ['Amylase Lipase', 'Pancreatic Enzymes']),
    catalogItem('CRP (C-Reactive Protein)', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '3-5 hrs' }
    ], '10-15 mins', 6, ['CRP']),
    catalogItem('Thyroid Profile (T3/T4/TSH)', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '3-6 hrs' }
    ], '3-6 hrs', 9, ['TFT', 'Thyroid Function'], '4 days ago'),
    catalogItem('Vitamin D (25-OH)', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '8-24 hrs' }
    ], '10-15 mins', 6, ['25 Hydroxy Vitamin D']),
    catalogItem('Vitamin B12', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '8-24 hrs' }
    ], '10-15 mins', 6, ['B12', 'Cobalamin']),
    catalogItem('Ferritin', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '6-12 hrs' }
    ], '10-15 mins', 6, ['Serum Ferritin']),
    catalogItem('Dengue NS1 / IgM / IgG', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '12-18 mins', 8, ['Dengue Profile', 'Dengue NS1']),
    catalogItem('Malaria Antigen / Smear', 'Hematology', [
        { label: 'Sample Type', value: 'Whole Blood' },
        { label: 'Tube', value: 'EDTA (Purple)' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '15-20 mins', 7, ['MP', 'Malarial Parasite']),
    catalogItem('Urine Routine & Microscopy', 'Clinical Pathology', [
        { label: 'Sample Type', value: 'Midstream Urine' },
        { label: 'Container', value: 'Sterile urine container' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '12-18 mins', 9, ['Urine R/M', 'Urinalysis']),
    catalogItem('Stool Routine Examination', 'Clinical Pathology', [
        { label: 'Sample Type', value: 'Fresh Stool' },
        { label: 'Container', value: 'Clean wide-mouth container' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-6 hrs' }
    ], '12-18 mins', 7, ['Stool R/E', 'Stool Routine']),
    catalogItem('Urine Culture & Sensitivity', 'Microbiology', [
        { label: 'Sample Type', value: 'Midstream Urine' },
        { label: 'Transport Media', value: 'Sterile urine container' },
        { label: 'Incubation', value: '24-48 hrs' },
        { label: 'Reporting TAT', value: '48-72 hrs' }
    ], '48-72 hrs', 9, ['Urine C/S', 'Urine Culture']),
    catalogItem('Blood Culture & Sensitivity', 'Microbiology', [
        { label: 'Sample Type', value: 'Blood' },
        { label: 'Transport Media', value: 'Blood culture bottle' },
        { label: 'Incubation', value: '48-120 hrs' },
        { label: 'Reporting TAT', value: '2-5 days' }
    ], '2-5 days', 9, ['Blood C/S', 'Blood Culture']),
    catalogItem('Culture & Sensitivity (C/S)', 'Microbiology', [
        { label: 'Sample Type', value: 'Pus / Urine / Blood' },
        { label: 'Transport Media', value: 'Sterile container' },
        { label: 'Incubation', value: '24-48 hrs' },
        { label: 'Reporting TAT', value: '48-72 hrs' }
    ], '48-72 hrs', 9, ['C/S', 'Culture Sensitivity'], '1 week ago'),
    catalogItem('Sputum AFB Smear', 'Microbiology', [
        { label: 'Sample Type', value: 'Early morning sputum' },
        { label: 'Transport Media', value: 'Sterile sputum container' },
        { label: 'Incubation', value: 'Same day smear processing' },
        { label: 'Reporting TAT', value: '24 hrs' }
    ], '20-30 mins', 7, ['AFB', 'Acid Fast Bacilli']),
    catalogItem('Gram Stain', 'Microbiology', [
        { label: 'Sample Type', value: 'Pus / Body fluid / Swab' },
        { label: 'Transport Media', value: 'Sterile container / swab' },
        { label: 'Incubation', value: 'Direct smear' },
        { label: 'Reporting TAT', value: '2-4 hrs' }
    ], '10-15 mins', 6, ['Gram Smear']),
    catalogItem('FNAC Cytology', 'Pathology', [
        { label: 'Sample Type', value: 'Aspirate smear' },
        { label: 'Container', value: 'Slides / fixative' },
        { label: 'Reporting TAT', value: '24-48 hrs' },
        { label: 'Clinical Details', value: 'Site, duration, and provisional diagnosis required' }
    ], '30-45 mins', 10, ['FNAC']),
    catalogItem('Histopathology Biopsy', 'Pathology', [
        { label: 'Sample Type', value: 'Tissue biopsy' },
        { label: 'Container', value: '10% neutral buffered formalin' },
        { label: 'Reporting TAT', value: '3-5 days' },
        { label: 'Clinical Details', value: 'Site, procedure, and clinical impression required' }
    ], '3-5 days', 12, ['HPE', 'Biopsy']),
    catalogItem('Pap Smear', 'Pathology', [
        { label: 'Sample Type', value: 'Cervical smear' },
        { label: 'Container', value: 'Slide / liquid based cytology vial' },
        { label: 'Reporting TAT', value: '2-4 days' },
        { label: 'Clinical Details', value: 'LMP, symptoms, and relevant history required' }
    ], '2-4 days', 9, ['PAP', 'Cervical Cytology']),
    catalogItem('RT-PCR Respiratory Panel', 'Molecular', [
        { label: 'Sample Type', value: 'Nasopharyngeal swab' },
        { label: 'Transport Media', value: 'VTM' },
        { label: 'Cold Chain', value: 'Required (2-8 C)' },
        { label: 'Reporting TAT', value: '24 hrs' }
    ], '45-60 mins', 11, ['PCR Respiratory Panel'], '3 days ago'),
    catalogItem('COVID-19 RT-PCR', 'Molecular', [
        { label: 'Sample Type', value: 'Nasopharyngeal / oropharyngeal swab' },
        { label: 'Transport Media', value: 'VTM' },
        { label: 'Cold Chain', value: 'Required (2-8 C)' },
        { label: 'Reporting TAT', value: '12-24 hrs' }
    ], '45-60 mins', 10, ['SARS-CoV-2 PCR', 'Covid PCR']),
    catalogItem('HIV / HBsAg / HCV Screening', 'Immunology', [
        { label: 'Sample Type', value: 'Serum' },
        { label: 'Tube', value: 'Yellow/Red' },
        { label: 'Fasting Required', value: 'No' },
        { label: 'Reporting TAT', value: '4-8 hrs' }
    ], '15-20 mins', 8, ['Viral Markers', 'HIV HBsAg HCV'])
];

export const REQUIRED_SECTIONS_BY_CATEGORY: Record<string, string[]> = {
    Hematology: ['Sample Type', 'Tube', 'Fasting Required', 'Reporting TAT'],
    Biochemistry: ['Sample Type', 'Tube', 'Fasting Required', 'Reporting TAT'],
    Microbiology: ['Sample Type', 'Transport Media', 'Incubation', 'Reporting TAT'],
    Immunology: ['Sample Type', 'Tube', 'Reporting TAT'],
    Molecular: ['Sample Type', 'Transport Media', 'Cold Chain', 'Reporting TAT'],
    Pathology: ['Sample Type', 'Container', 'Reporting TAT'],
    'Clinical Pathology': ['Sample Type', 'Container', 'Fasting Required', 'Reporting TAT'],
    Custom: ['Sample Type', 'Reporting TAT']
};

export const DEFAULT_DOMAINS = [
    'Hematology',
    'Biochemistry',
    'Microbiology',
    'Immunology',
    'Molecular',
    'Pathology',
    'Clinical Pathology'
];

export const LAB_TEMPLATE_REPORT_TYPES: Array<{ value: LabTemplate['reportType']; label: string }> = [
    { value: 'routine', label: 'Routine Report' },
    { value: 'critical', label: 'Critical Value Alert' },
    { value: 'microbiology-prelim', label: 'Microbiology Preliminary' },
    { value: 'microbiology-final', label: 'Microbiology Final C/S' },
    { value: 'histopath', label: 'Histopath / Cytology' },
    { value: 'molecular', label: 'Molecular / PCR' },
    { value: 'amended', label: 'Amended / Corrected' }
];

export const LAB_TEMPLATE_STATUS_OPTIONS: Array<{ value: LabTemplate['status']; label: string }> = [
    { value: 'draft', label: 'Draft' },
    { value: 'in_review', label: 'In Review' },
    { value: 'approved', label: 'Approved' },
    { value: 'active', label: 'Active' },
    { value: 'retired', label: 'Retired' }
];

const templateSlug = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'template';

export const buildDefaultLabTemplates = (): LabTemplate[] => {
    return LAB_TEMPLATE_CATALOG.map((item, index) => ({
        id: `LAB-CAT-${index + 1}-${templateSlug(item.testName)}`,
        testName: item.testName,
        category: item.category,
        aliases: item.aliases || [],
        reportType: 'routine',
        status: 'active',
        department: item.category,
        ownershipScope: 'department',
        effectiveFrom: new Date().toISOString().split('T')[0],
        effectiveTo: '',
        approvedBy: 'catalog',
        approvedAt: new Date().toISOString(),
        schemaVersion: 1,
        sections: item.sections.map((section, idx) => ({
            id: `SEC-${index + 1}-${idx + 1}`,
            label: section.label,
            type: 'text',
            value: section.value
        })),
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'catalog',
        usageCount: Math.floor(Math.random() * 25) + 1,
        lastUsed: item.lastUsed,
        source: 'catalog'
    }));
};


