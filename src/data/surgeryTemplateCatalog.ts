export type TemplateSection = { label: string; value: string };

export type TemplateSectionType = 'text' | 'textarea' | 'list' | 'table' | 'doc';

export type SurgeryTemplateTable = {
    columns: string[];
    rows: string[][];
};

export type SurgeryTemplateSection = {
    id: string;
    label: string;
    type: TemplateSectionType;
    required?: boolean;
    value: string;
    table?: SurgeryTemplateTable;
};

export type SurgeryTemplate = {
    id: string;
    procedure: string;
    category: string;
    aliases?: string[];
    sections: SurgeryTemplateSection[];
    reportType: 'routine' | 'critical' | 'implant' | 'anesthesia' | 'amended';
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

export type TemplateCatalogItem = {
    procedure: string;
    category: string;
    sections: TemplateSection[];
    template: string;
    estimatedMins: string;
    lastUsed: string;
    fieldsCount: number;
};

export const SURGERY_TEMPLATE_CATALOG: TemplateCatalogItem[] = [
    {
        procedure: 'Laparoscopic Appendectomy',
        category: 'General Surgery',
        sections: [
            { label: 'Patient Position', value: 'Supine' },
            { label: 'Anesthesia', value: 'General Anesthesia (ETT)' },
            { label: 'Ports', value: '3 Ports' },
            { label: 'Findings', value: 'Inflamed Appendix' },
            { label: 'Closure', value: 'Standard' },
            { label: 'Specimen', value: 'Appendix sent' }
        ],
        template: [
            'Patient Position: Supine',
            'Anesthesia: General Anesthesia (ETT)',
            'Ports: 3 (Umbilical 10mm, RIF 5mm, Suprapubic 5mm)',
            'Findings: Inflamed appendix with mild adhesions',
            'Procedure: Pneumoperitoneum established -> ports placed -> appendix identified -> mesoappendix divided -> base ligated -> appendix removed',
            'Blood Loss: Minimal (<10 ml)',
            'Specimen: Appendix sent for histopathology'
        ].join('\n'),
        estimatedMins: '3-5 minutes',
        lastUsed: '2 days ago',
        fieldsCount: 15
    },
    {
        procedure: 'Open Appendectomy',
        category: 'General Surgery',
        sections: [
            { label: 'Incision', value: 'RIF (Lanz)' },
            { label: 'Anesthesia', value: 'Spinal / GA' },
            { label: 'Findings', value: 'Inflamed Appendix' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Incision: Right iliac fossa (Lanz)',
            'Anesthesia: Spinal / GA',
            'Findings: Inflamed appendix without perforation',
            'Procedure: Appendiceal base ligated -> appendix removed -> hemostasis secured',
            'Closure: Layered closure with skin sutures'
        ].join('\n'),
        estimatedMins: '2-4 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 12
    },
    {
        procedure: 'Laparoscopic Cholecystectomy',
        category: 'General Surgery',
        sections: [
            { label: 'Patient Position', value: 'Reverse Trendelenburg' },
            { label: 'Anesthesia', value: 'General Anesthesia' },
            { label: 'Ports', value: '4 Ports' },
            { label: 'Findings', value: 'Gallbladder inflamed' },
            { label: 'Closure', value: 'Standard' }
        ],
        template: [
            'Patient Position: Reverse Trendelenburg',
            'Anesthesia: General Anesthesia',
            'Ports: 4 (Umbilical 10mm + 3 x 5mm)',
            'Findings: Inflamed gallbladder, Calot\'s triangle identified',
            'Procedure: Cystic duct and artery clipped and divided -> gallbladder dissected off liver bed',
            'Blood Loss: Minimal',
            'Specimen: Gallbladder sent'
        ].join('\n'),
        estimatedMins: '4-6 minutes',
        lastUsed: '5 days ago',
        fieldsCount: 18
    },
    {
        procedure: 'Hernia Repair (Inguinal)',
        category: 'General Surgery',
        sections: [
            { label: 'Approach', value: 'Open' },
            { label: 'Mesh', value: 'Prolene' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Approach: Open inguinal incision',
            'Findings: Indirect hernia sac identified',
            'Procedure: Sac dissected and reduced -> mesh placed and fixed',
            'Closure: Layered with skin sutures'
        ].join('\n'),
        estimatedMins: '3-5 minutes',
        lastUsed: '3 days ago',
        fieldsCount: 12
    },
    {
        procedure: 'Total Knee Replacement',
        category: 'Orthopedic',
        sections: [
            { label: 'Approach', value: 'Midline' },
            { label: 'Implant', value: 'Cemented' },
            { label: 'Tourniquet', value: 'Used' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Approach: Midline incision with medial parapatellar arthrotomy',
            'Implant: Cemented femoral and tibial components',
            'Tourniquet: Applied and released after cementing',
            'Findings: Severe osteoarthritis',
            'Closure: Layered closure with drain placement'
        ].join('\n'),
        estimatedMins: '6-8 minutes',
        lastUsed: '3 days ago',
        fieldsCount: 14
    },
    {
        procedure: 'Intramedullary Nailing (Tibia)',
        category: 'Orthopedic',
        sections: [
            { label: 'Approach', value: 'Patellar Tendon Split' },
            { label: 'Implant', value: 'IM Nail' },
            { label: 'Locking', value: 'Proximal/Distal' }
        ],
        template: [
            'Approach: Patellar tendon split',
            'Implant: Tibial IM nail inserted and locked',
            'Reduction: Achieved under fluoroscopy',
            'Closure: Layered with sterile dressing'
        ].join('\n'),
        estimatedMins: '5-7 minutes',
        lastUsed: '1 day ago',
        fieldsCount: 11
    },
    {
        procedure: 'Craniotomy (Tumor Excision)',
        category: 'Neurosurgery',
        sections: [
            { label: 'Position', value: 'Supine with head fixation' },
            { label: 'Approach', value: 'Frontal' },
            { label: 'Closure', value: 'Dural + scalp' }
        ],
        template: [
            'Position: Supine with head fixed (Mayfield)',
            'Approach: Frontal craniotomy',
            'Findings: Tumor visualized and excised',
            'Hemostasis: Achieved with bipolar and hemostatic agents',
            'Closure: Dural closure, bone flap secured, scalp closed'
        ].join('\n'),
        estimatedMins: '7-10 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 16
    },
    {
        procedure: 'LSCS (Lower Segment Cesarean Section)',
        category: 'Obstetrics',
        sections: [
            { label: 'Incision', value: 'Pfannenstiel' },
            { label: 'Delivery', value: 'Live baby' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Incision: Pfannenstiel',
            'Delivery: Live baby delivered, placenta expelled',
            'Findings: Uterus normal',
            'Closure: Uterus and abdominal wall closed in layers'
        ].join('\n'),
        estimatedMins: '4-6 minutes',
        lastUsed: 'Today',
        fieldsCount: 13
    },
    {
        procedure: 'TURP',
        category: 'Urology',
        sections: [
            { label: 'Anesthesia', value: 'Spinal' },
            { label: 'Instrument', value: 'Resectoscope' },
            { label: 'Irrigation', value: 'Glycine' }
        ],
        template: [
            'Anesthesia: Spinal',
            'Instrument: Resectoscope used',
            'Findings: Enlarged prostate with obstruction',
            'Procedure: Resection of adenoma with hemostasis',
            'Post-op: 3-way catheter with irrigation'
        ].join('\n'),
        estimatedMins: '3-5 minutes',
        lastUsed: '6 days ago',
        fieldsCount: 12
    },
    {
        procedure: 'Ureteric Stent (DJ) Insertion',
        category: 'Urology',
        sections: [
            { label: 'Anesthesia', value: 'Spinal/GA' },
            { label: 'Cystoscopy', value: '30 degree scope' },
            { label: 'Stent', value: 'DJ 6F' }
        ],
        template: [
            'Anesthesia: Spinal/GA',
            'Cystoscopy: Bladder inspected, ureteric orifice identified',
            'Procedure: Guidewire passed -> DJ stent inserted under vision',
            'Findings: Ureteric narrowing/stone',
            'Post-op: Foley catheter placed'
        ].join('\n'),
        estimatedMins: '2-4 minutes',
        lastUsed: '5 days ago',
        fieldsCount: 10
    },
    {
        procedure: 'Circumcision',
        category: 'Urology',
        sections: [
            { label: 'Anesthesia', value: 'Local/GA' },
            { label: 'Technique', value: 'Sleeve' },
            { label: 'Closure', value: 'Absorbable' }
        ],
        template: [
            'Anesthesia: Local/GA',
            'Technique: Sleeve excision of prepuce',
            'Hemostasis: Achieved with cautery',
            'Closure: Absorbable interrupted sutures'
        ].join('\n'),
        estimatedMins: '1-2 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 9
    },
    {
        procedure: 'Vaginal Hysterectomy',
        category: 'Obstetrics',
        sections: [
            { label: 'Indication', value: 'Prolapse/DUB' },
            { label: 'Anesthesia', value: 'Spinal' },
            { label: 'Closure', value: 'Vault closed' }
        ],
        template: [
            'Indication: Prolapse/DUB',
            'Anesthesia: Spinal',
            'Procedure: Uterus removed vaginally, pedicles secured',
            'Hemostasis: Achieved',
            'Closure: Vault closed with absorbable sutures'
        ].join('\n'),
        estimatedMins: '5-7 minutes',
        lastUsed: '4 days ago',
        fieldsCount: 13
    },
    {
        procedure: 'Myomectomy',
        category: 'Obstetrics',
        sections: [
            { label: 'Approach', value: 'Open' },
            { label: 'Findings', value: 'Multiple fibroids' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Approach: Open Pfannenstiel',
            'Findings: Multiple fibroids',
            'Procedure: Enucleation of fibroids with hemostasis',
            'Closure: Uterus closed in layers'
        ].join('\n'),
        estimatedMins: '6-8 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 12
    },
    {
        procedure: 'External Fixation (Tibia)',
        category: 'Orthopedic',
        sections: [
            { label: 'Approach', value: 'Percutaneous' },
            { label: 'Fixator', value: 'Uniplanar' },
            { label: 'Reduction', value: 'Closed' }
        ],
        template: [
            'Approach: Percutaneous pin placement',
            'Reduction: Closed reduction under imaging',
            'Fixator: Uniplanar external fixator applied',
            'Closure: Pin sites dressed'
        ].join('\n'),
        estimatedMins: '3-5 minutes',
        lastUsed: '4 days ago',
        fieldsCount: 10
    },
    {
        procedure: 'Arthroscopy (Knee)',
        category: 'Orthopedic',
        sections: [
            { label: 'Portals', value: 'AL + AM' },
            { label: 'Findings', value: 'Meniscal tear' },
            { label: 'Procedure', value: 'Partial meniscectomy' }
        ],
        template: [
            'Portals: Anterolateral and anteromedial',
            'Findings: Meniscal tear',
            'Procedure: Partial meniscectomy performed',
            'Closure: Portal closure and dressing'
        ].join('\n'),
        estimatedMins: '3-4 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 11
    },
    {
        procedure: 'Endoscopic Sinus Surgery (FESS)',
        category: 'ENT',
        sections: [
            { label: 'Anesthesia', value: 'GA' },
            { label: 'Endoscope', value: '0/30 degree' },
            { label: 'Findings', value: 'Polyps' }
        ],
        template: [
            'Anesthesia: GA',
            'Endoscope: 0/30 degree',
            'Findings: Polyps and mucosal edema',
            'Procedure: Uncinectomy + middle meatal antrostomy',
            'Hemostasis: Achieved'
        ].join('\n'),
        estimatedMins: '4-6 minutes',
        lastUsed: '3 days ago',
        fieldsCount: 13
    },
    {
        procedure: 'Tympanoplasty',
        category: 'ENT',
        sections: [
            { label: 'Approach', value: 'Post-aural' },
            { label: 'Graft', value: 'Temporalis fascia' },
            { label: 'Findings', value: 'TM perforation' }
        ],
        template: [
            'Approach: Post-aural',
            'Findings: TM perforation',
            'Procedure: Graft placement with underlay technique',
            'Closure: Layered'
        ].join('\n'),
        estimatedMins: '4-5 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 12
    },
    {
        procedure: 'Cataract Surgery (Phaco)',
        category: 'Ophthalmology',
        sections: [
            { label: 'Anesthesia', value: 'Topical' },
            { label: 'IOL', value: 'Foldable' },
            { label: 'Closure', value: 'Self-sealing' }
        ],
        template: [
            'Anesthesia: Topical',
            'Procedure: Phacoemulsification with IOL implantation',
            'IOL: Foldable posterior chamber',
            'Closure: Self-sealing corneal wound'
        ].join('\n'),
        estimatedMins: '2-3 minutes',
        lastUsed: 'Today',
        fieldsCount: 10
    },
    {
        procedure: 'Trabeculectomy',
        category: 'Ophthalmology',
        sections: [
            { label: 'Anesthesia', value: 'Peribulbar' },
            { label: 'Flap', value: 'Scleral' },
            { label: 'Closure', value: 'Conjunctival' }
        ],
        template: [
            'Anesthesia: Peribulbar',
            'Procedure: Scleral flap created -> trabecular block excised',
            'Closure: Conjunctiva closed watertight'
        ].join('\n'),
        estimatedMins: '4-5 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 11
    },
    {
        procedure: 'Coronary Angiography',
        category: 'Cardiology',
        sections: [
            { label: 'Access', value: 'Radial' },
            { label: 'Findings', value: 'CAD' },
            { label: 'Contrast', value: 'Non-ionic' }
        ],
        template: [
            'Access: Radial',
            'Procedure: Coronary angiography performed',
            'Findings: CAD noted',
            'Closure: Radial compression band applied'
        ].join('\n'),
        estimatedMins: '3-4 minutes',
        lastUsed: '3 days ago',
        fieldsCount: 10
    },
    {
        procedure: 'Pacemaker Implantation',
        category: 'Cardiology',
        sections: [
            { label: 'Anesthesia', value: 'Local' },
            { label: 'Device', value: 'Single chamber' },
            { label: 'Pocket', value: 'Left pectoral' }
        ],
        template: [
            'Anesthesia: Local',
            'Procedure: Pocket created -> lead positioned -> generator connected',
            'Testing: Adequate thresholds confirmed',
            'Closure: Layered'
        ].join('\n'),
        estimatedMins: '5-7 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 14
    },
    {
        procedure: 'Upper GI Endoscopy',
        category: 'Gastroenterology',
        sections: [
            { label: 'Sedation', value: 'IV' },
            { label: 'Findings', value: 'Gastritis' },
            { label: 'Biopsy', value: 'Yes/No' }
        ],
        template: [
            'Sedation: IV',
            'Findings: Gastritis noted',
            'Procedure: Biopsy taken from antrum',
            'Post-op: Observed'
        ].join('\n'),
        estimatedMins: '2-3 minutes',
        lastUsed: '5 days ago',
        fieldsCount: 9
    },
    {
        procedure: 'Colonoscopy',
        category: 'Gastroenterology',
        sections: [
            { label: 'Sedation', value: 'IV' },
            { label: 'Findings', value: 'Polyps' },
            { label: 'Intervention', value: 'Polypectomy' }
        ],
        template: [
            'Sedation: IV',
            'Findings: Polyps in sigmoid',
            'Procedure: Polypectomy performed',
            'Post-op: Observed'
        ].join('\n'),
        estimatedMins: '3-4 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 10
    },
    {
        procedure: 'Split Thickness Skin Graft',
        category: 'Plastic Surgery',
        sections: [
            { label: 'Donor Site', value: 'Thigh' },
            { label: 'Recipient Site', value: 'Wound' },
            { label: 'Dressing', value: 'Tie-over' }
        ],
        template: [
            'Donor Site: Thigh',
            'Recipient Site: Wound bed prepared',
            'Procedure: STSG harvested and applied',
            'Dressing: Tie-over dressing applied'
        ].join('\n'),
        estimatedMins: '4-5 minutes',
        lastUsed: '6 days ago',
        fieldsCount: 11
    },
    {
        procedure: 'Cleft Lip Repair',
        category: 'Pediatric Surgery',
        sections: [
            { label: 'Technique', value: 'Millard' },
            { label: 'Anesthesia', value: 'GA' },
            { label: 'Closure', value: 'Layered' }
        ],
        template: [
            'Technique: Millard rotation-advancement',
            'Anesthesia: GA',
            'Procedure: Cleft repaired with muscle re-approximation',
            'Closure: Layered'
        ].join('\n'),
        estimatedMins: '5-6 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 12
    },
    {
        procedure: 'Hirschsprung Pull-through',
        category: 'Pediatric Surgery',
        sections: [
            { label: 'Approach', value: 'Trans-anal' },
            { label: 'Findings', value: 'Aganglionic segment' },
            { label: 'Anastomosis', value: 'Colo-anal' }
        ],
        template: [
            'Approach: Trans-anal',
            'Findings: Aganglionic segment identified',
            'Procedure: Pull-through performed',
            'Anastomosis: Colo-anal'
        ].join('\n'),
        estimatedMins: '6-8 minutes',
        lastUsed: '3 weeks ago',
        fieldsCount: 13
    },
    {
        procedure: 'AV Fistula Creation',
        category: 'Vascular Surgery',
        sections: [
            { label: 'Site', value: 'Radiocephalic' },
            { label: 'Anesthesia', value: 'Local' },
            { label: 'Anastomosis', value: 'End-to-side' }
        ],
        template: [
            'Site: Radiocephalic',
            'Anesthesia: Local',
            'Procedure: End-to-side anastomosis',
            'Thrill: Present'
        ].join('\n'),
        estimatedMins: '3-4 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 10
    },
    {
        procedure: 'Port-a-Cath Insertion',
        category: 'Oncology',
        sections: [
            { label: 'Access', value: 'IJV' },
            { label: 'Device', value: 'Port' },
            { label: 'Confirmation', value: 'C-arm' }
        ],
        template: [
            'Access: IJV',
            'Procedure: Port-a-cath inserted',
            'Confirmation: Position confirmed on C-arm',
            'Closure: Layered'
        ].join('\n'),
        estimatedMins: '3-5 minutes',
        lastUsed: '2 weeks ago',
        fieldsCount: 11
    },
    {
        procedure: 'Mastectomy',
        category: 'Oncology',
        sections: [
            { label: 'Approach', value: 'Modified radical' },
            { label: 'Findings', value: 'Breast mass' },
            { label: 'Drain', value: 'Placed' }
        ],
        template: [
            'Approach: Modified radical',
            'Findings: Breast mass excised',
            'Procedure: Mastectomy with axillary clearance',
            'Drain: Placed'
        ].join('\n'),
        estimatedMins: '6-8 minutes',
        lastUsed: '1 week ago',
        fieldsCount: 14
    },
    {
        procedure: 'Kidney Transplant',
        category: 'Transplant',
        sections: [
            { label: 'Donor', value: 'Living' },
            { label: 'Anastomosis', value: 'Iliac vessels' },
            { label: 'Ureter', value: 'Reimplanted' }
        ],
        template: [
            'Donor: Living',
            'Procedure: Graft placed in iliac fossa',
            'Anastomosis: Iliac vessels',
            'Ureter: Reimplanted into bladder'
        ].join('\n'),
        estimatedMins: '12-15 minutes',
        lastUsed: '1 month ago',
        fieldsCount: 18
    },
    {
        procedure: 'Liver Transplant',
        category: 'Transplant',
        sections: [
            { label: 'Donor', value: 'Living/Deceased' },
            { label: 'Anastomosis', value: 'Hepatic vessels' },
            { label: 'Bile Duct', value: 'Reconstruction' }
        ],
        template: [
            'Donor: Living/Deceased',
            'Procedure: Total hepatectomy -> graft implantation',
            'Anastomosis: Hepatic vessels',
            'Bile Duct: Reconstruction completed'
        ].join('\n'),
        estimatedMins: '15-20 minutes',
        lastUsed: '2 months ago',
        fieldsCount: 20
    },
    {
        procedure: 'VATS (Lobectomy)',
        category: 'Thoracic Surgery',
        sections: [
            { label: 'Approach', value: 'VATS' },
            { label: 'Lobe', value: 'Upper' },
            { label: 'Chest Tube', value: 'Placed' }
        ],
        template: [
            'Approach: VATS',
            'Procedure: Lobectomy performed',
            'Lobe: Upper',
            'Chest Tube: Placed'
        ].join('\n'),
        estimatedMins: '8-10 minutes',
        lastUsed: '3 weeks ago',
        fieldsCount: 14
    }
];

export const buildSectionsFromTemplate = (template: string): TemplateSection[] => {
    if (!template) return [];
    const lines = template.split('\n').map(l => l.trim()).filter(Boolean);
    const sections: TemplateSection[] = [];
    for (const line of lines) {
        const parts = line.split(':');
        if (parts.length >= 2) {
            const label = parts[0].trim();
            const value = parts.slice(1).join(':').trim();
            if (label && value) sections.push({ label, value });
        }
    }
    return sections;
};

export const REQUIRED_SECTIONS_BY_CATEGORY: Record<string, string[]> = {
    'General Surgery': ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Closure'],
    Orthopedic: ['Diagnosis', 'Procedure', 'Implant', 'Tourniquet', 'Closure'],
    Orthopedics: ['Diagnosis', 'Procedure', 'Implant', 'Tourniquet', 'Closure'],
    Neurosurgery: ['Diagnosis', 'Procedure', 'Findings', 'Hemostasis', 'Closure'],
    Obstetrics: ['Indication', 'Procedure', 'Delivery', 'Findings', 'Closure'],
    'Obstetrics & Gynecology': ['Indication', 'Procedure', 'Delivery', 'Findings', 'Closure'],
    Urology: ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Post-op'],
    ENT: ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Closure'],
    Ophthalmology: ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Closure'],
    Cardiology: ['Diagnosis', 'Procedure', 'Access', 'Findings', 'Closure'],
    Gastroenterology: ['Diagnosis', 'Procedure', 'Sedation', 'Findings', 'Post-op'],
    'Plastic Surgery': ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Closure'],
    'Pediatric Surgery': ['Diagnosis', 'Procedure', 'Anesthesia', 'Findings', 'Closure'],
    'Vascular Surgery': ['Diagnosis', 'Procedure', 'Anastomosis', 'Findings', 'Closure'],
    Oncology: ['Diagnosis', 'Procedure', 'Findings', 'Closure', 'Drain'],
    Transplant: ['Diagnosis', 'Procedure', 'Anastomosis', 'Findings', 'Closure'],
    'Thoracic Surgery': ['Diagnosis', 'Procedure', 'Findings', 'Closure', 'Chest Tube'],
    Custom: ['Procedure', 'Findings', 'Closure']
};

export const DEFAULT_DOMAINS = [
    'General Surgery',
    'Orthopedic',
    'Neurosurgery',
    'Obstetrics',
    'Urology',
    'ENT',
    'Ophthalmology',
    'Cardiology',
    'Gastroenterology',
    'Plastic Surgery',
    'Pediatric Surgery',
    'Vascular Surgery',
    'Oncology',
    'Transplant',
    'Thoracic Surgery'
];

export const SURGERY_TEMPLATE_REPORT_TYPES: Array<{ value: SurgeryTemplate['reportType']; label: string }> = [
    { value: 'routine', label: 'Routine OT Note' },
    { value: 'critical', label: 'Critical OT Event' },
    { value: 'implant', label: 'Implant / Device Record' },
    { value: 'anesthesia', label: 'Anesthesia Handover' },
    { value: 'amended', label: 'Amended / Corrected' }
];

export const SURGERY_TEMPLATE_STATUS_OPTIONS: Array<{ value: SurgeryTemplate['status']; label: string }> = [
    { value: 'draft', label: 'Draft' },
    { value: 'in_review', label: 'In Review' },
    { value: 'approved', label: 'Approved' },
    { value: 'active', label: 'Active' },
    { value: 'retired', label: 'Retired' }
];

export const SMART_PLACEHOLDERS = [
    { label: 'Patient Name', token: '{{patient_name}}' },
    { label: 'UHID', token: '{{patient_uhid}}' },
    { label: 'Age', token: '{{patient_age}}' },
    { label: 'Gender', token: '{{patient_gender}}' },
    { label: 'Surgeon', token: '{{surgeon}}' },
    { label: 'Anesthetist', token: '{{anesthetist}}' },
    { label: 'OT', token: '{{ot}}' },
    { label: 'Date', token: '{{date}}' },
    { label: 'Time', token: '{{time}}' },
    { label: 'Diagnosis', token: '{{diagnosis}}' }
];

export const buildDefaultTemplates = (): SurgeryTemplate[] => {
    const now = new Date().toISOString();
    return SURGERY_TEMPLATE_CATALOG.map((item, index) => ({
        id: `TPL-${index + 1}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        procedure: item.procedure,
        category: item.category,
        aliases: [],
        reportType: 'routine',
        status: 'active',
        department: item.category,
        ownershipScope: 'department',
        effectiveFrom: new Date().toISOString().split('T')[0],
        effectiveTo: '',
        approvedBy: 'catalog',
        approvedAt: now,
        schemaVersion: 1,
        sections: buildSectionsFromTemplate(item.template).map((section, idx) => ({
            id: `SEC-${index + 1}-${idx + 1}`,
            label: section.label,
            type: 'text',
            value: section.value,
            required: (REQUIRED_SECTIONS_BY_CATEGORY[item.category] || REQUIRED_SECTIONS_BY_CATEGORY.Custom).includes(section.label)
        })),
        version: 1,
        updatedAt: now,
        updatedBy: 'catalog',
        usageCount: Math.floor(Math.random() * 25) + 1,
        lastUsed: item.lastUsed,
        source: 'catalog'
    }));
};
