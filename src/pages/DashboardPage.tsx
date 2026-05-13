import React, { useMemo, useState, useRef, useEffect } from 'react';
import { 
  ChevronDown, Target, BarChart3, MoreHorizontal, X, Settings2, 
  TrendingUp, Minus, Users as UsersIcon, Calendar, FlaskConical, Pill, Banknote, 
  ClipboardList, Filter, Monitor
} from 'lucide-react';
import { FormInput } from '../components/ui/form';
import { useDataStore } from '../context/dataStore';
import { getDashboardAnalytics } from '../utils/api';
import { isLabOrderPending, isLabOrderPublished } from '../utils/labWorkflow';
import { getDrugInventoryMeta } from '../utils/inventoryStatus';

/**
 * Unified Dashboard Layout
 * - ROW 1: Top Stat Cards
 * - ROW 2: Revenue Split (100%)
 * - ROW 3: Revenue Performance Line Chart (100%)
 * - ROW 4: Patient Conversion (50%) + Payment Mix (50%)
 * - ROW 5: Department Performance Data Grid (100%)
 */

export default function DashboardPage() {
  const { state } = useDataStore();
  type RevenueRangeOption = 'Last 7 Days' | 'Monthly' | 'Quarterly' | 'Yearly';
  const [dashboardAnalytics, setDashboardAnalytics] = useState<null | {
    generatedAt: string;
    totals: {
      patients: number;
      appointmentsToday: number;
      labOrders: number;
      labPending: number;
      pharmacyAlerts: number;
      revenueToday: number;
      unbilledChargesTotal: number;
      activeDepartments: number;
      appointmentsTotal: number;
      surgeriesTotal: number;
      revenueTotal: number;
    };
  }>(null);
  // ==========================================
  // SHARED STATE & REFS
  // ==========================================
  const chartContainerRef = useRef<HTMLDivElement>(null);
  type FilterCardId = 'patientConv' | 'paymentMix';
  type DateRange = { start: string; end: string };
  type RevenueBucket = {
    label: string;
    title: string;
    segments: number[];
  };

  // Global Filter States
  const [selectedDates, setSelectedDates] = useState<Record<string, string>>({});
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [activeFunnel, setActiveFunnel] = useState<string | null>(null);
  const [draftCustomRanges, setDraftCustomRanges] = useState<Record<string, DateRange>>({});
  const [appliedCustomRanges, setAppliedCustomRanges] = useState<Record<string, DateRange | null>>({});

  const dateOptions = ['All', 'Today', 'Last 7 Days', 'Last 30 Days', 'Last 3 Months', 'Last 6 Months', 'Last 1 Year'];
  const revenueDateOptions: RevenueRangeOption[] = ['Last 7 Days', 'Monthly', 'Quarterly', 'Yearly'];
  const INR_SYMBOL = '\u20B9';
  const [selectedRevenueRange, setSelectedRevenueRange] = useState<RevenueRangeOption>('Last 7 Days');
  const [isRevenueDateOpen, setIsRevenueDateOpen] = useState(false);
  const brandPrimary = state.hospitalConfig?.primaryColor || '#10B981';
  const brandAccent = state.hospitalConfig?.accentColor || '#E91E6D';

  useEffect(() => {
    let cancelled = false;

    const loadAnalytics = async () => {
      try {
        const summary = await getDashboardAnalytics();
        if (!cancelled) {
          setDashboardAnalytics(summary);
        }
      } catch {
        if (!cancelled) {
          setDashboardAnalytics(null);
        }
      }
    };

    void loadAnalytics();
    return () => {
      cancelled = true;
    };
  }, [state.invoices.length, state.unbilledCharges.length, state.patients.length, state.appointments.length, state.labOrders.length, state.drugs.length, state.departments.length, state.surgeries.length]);
  const presetDays: Record<string, number> = {
    Today: 1,
    'Last 7 Days': 7,
    'Last 30 Days': 30,
    'Last 3 Months': 90,
    'Last 6 Months': 180,
    'Last 1 Year': 365,
  };

  const toInputDate = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getDefaultRange = (): DateRange => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 6);
    return { start: toInputDate(start), end: toInputDate(end) };
  };

  const parseDateValue = (value?: string | null) => {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const addDays = (date: Date, days: number) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  };
  const addMonths = (date: Date, months: number) => {
    const next = new Date(date);
    next.setMonth(next.getMonth() + months);
    return next;
  };
  const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

  const getFilterRange = (id: FilterCardId) => {
    const today = startOfDay(new Date());
    const selected = selectedDates[id];

    if (selected === 'All') {
      return { start: new Date(1970, 0, 1), end: addDays(today, 1) };
    }

    if (selected === 'Custom Range') {
      const customRange = appliedCustomRanges[id];
      const start = startOfDay(parseDateValue(customRange?.start) || addDays(today, -6));
      const rawEnd = startOfDay(parseDateValue(customRange?.end) || today);
      const normalizedEnd = rawEnd < start ? start : rawEnd;
      return { start, end: addDays(normalizedEnd, 1) };
    }

    const days = presetDays[selected || 'Last 7 Days'] ?? 7;
    const start = addDays(today, -(days - 1));
    return { start, end: addDays(today, 1) };
  };

  const isDateInRange = (value: string | undefined, range: { start: Date; end: Date }) => {
    const parsed = parseDateValue(value);
    return !!parsed && parsed >= range.start && parsed < range.end;
  };

  const formatDateLabel = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString('en-US', options);

  const trimCompactDecimal = (value: number, digits: number) =>
    value.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');

  const formatCompactCurrency = (value: number) => {
    const normalizedValue = Math.abs(Number(value || 0));
    const sign = value < 0 ? '-' : '';
    if (normalizedValue >= 10000000) return `${sign}${INR_SYMBOL}${trimCompactDecimal(normalizedValue / 10000000, 2)}Cr`;
    if (normalizedValue >= 100000) return `${sign}${INR_SYMBOL}${trimCompactDecimal(normalizedValue / 100000, 2)}L`;
    if (normalizedValue >= 1000) return `${sign}${INR_SYMBOL}${trimCompactDecimal(normalizedValue / 1000, 1)}K`;
    return `${INR_SYMBOL}${Math.round(value).toLocaleString('en-IN')}`;
  };

  // Reusable Header Filter Component
  const FilterDropdowns = ({ id }: { id: string }) => (
    <div className="flex items-center gap-2 relative z-40">
      <div className="relative">
        <button 
          onClick={() => { setActiveDropdown(activeDropdown === id ? null : id); setActiveFunnel(null); }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-100 text-slate-600 rounded-lg text-[10px] font-bold hover:bg-slate-100 transition-colors"
        >
          {selectedDates[id] || 'Last 7 Days'}
          <ChevronDown size={12} className="text-slate-400" />
        </button>
        {activeDropdown === id && (
          <div className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] border border-slate-100 p-2 z-[100] w-36 animate-in fade-in zoom-in-95 duration-200">
            {dateOptions.map(opt => (
              <button 
                key={opt} 
                onClick={() => {
                  setSelectedDates(prev => ({...prev, [id]: opt}));
                  setAppliedCustomRanges(prev => ({ ...prev, [id]: null }));
                  setActiveDropdown(null);
                }} 
                className="w-full text-left px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors"
              >
                {opt}
              </button>
            ))}
          </div>
        )}
      </div>
      
      <div className="relative">
        <button 
          onClick={() => {
            const isOpening = activeFunnel !== id;
            setActiveFunnel(activeFunnel === id ? null : id);
            setActiveDropdown(null);
            if (isOpening) {
              const fallback = appliedCustomRanges[id] || getDefaultRange();
              setDraftCustomRanges(prev => ({ ...prev, [id]: fallback }));
            }
          }}
          className={`flex items-center gap-1.5 px-2 py-1.5 border rounded-lg transition-colors ${activeFunnel === id ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
        >
          <Filter size={12} className={activeFunnel === id ? "text-blue-500" : "text-slate-500"} />
        </button>
        {activeFunnel === id && (
          <div className="absolute right-0 top-full mt-2 bg-white rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] border border-slate-100 p-5 z-[100] w-[260px] animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex justify-between items-center mb-4">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Custom Range</div>
              <X size={14} className="text-slate-400 cursor-pointer hover:text-slate-600" onClick={() => setActiveFunnel(null)} />
            </div>
            <div className="flex flex-col gap-3 mb-5">
              <div>
                <label className="text-[9px] font-bold text-slate-500 uppercase ml-1 mb-1 block">Start Date</label>
                <FormInput
                  type="date"
                  value={draftCustomRanges[id]?.start || getDefaultRange().start}
                  onChange={(event) =>
                    setDraftCustomRanges(prev => ({
                      ...prev,
                      [id]: { ...(prev[id] || getDefaultRange()), start: event.target.value },
                    }))
                  }
                  className="h-8 rounded-lg border-slate-200 p-2 text-xs font-semibold text-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-50"
                />
              </div>
              <div>
                <label className="text-[9px] font-bold text-slate-500 uppercase ml-1 mb-1 block">End Date</label>
                <FormInput
                  type="date"
                  value={draftCustomRanges[id]?.end || getDefaultRange().end}
                  onChange={(event) =>
                    setDraftCustomRanges(prev => ({
                      ...prev,
                      [id]: { ...(prev[id] || getDefaultRange()), end: event.target.value },
                    }))
                  }
                  className="h-8 rounded-lg border-slate-200 p-2 text-xs font-semibold text-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-50"
                />
              </div>
            </div>
            <button
              onClick={() => {
                const range = draftCustomRanges[id] || getDefaultRange();
                setAppliedCustomRanges(prev => ({ ...prev, [id]: range }));
                setSelectedDates(prev => ({ ...prev, [id]: 'Custom Range' }));
                setActiveFunnel(null);
              }}
              className="w-full bg-blue-600 text-white rounded-xl py-2.5 text-[11px] font-black hover:bg-blue-700 transition-colors uppercase tracking-wider shadow-md hover:shadow-lg"
            >
              Apply Filter
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // ==========================================
  // TOP CARDS DATA
  // ==========================================
  const todayIso = toInputDate(new Date());
  const todayAppointments = state.appointments.filter(appointment => appointment.date === todayIso);
  const labPending = state.labOrders.filter(isLabOrderPending).length;
  const pharmacyAlerts = state.drugs.filter(drug => {
    const meta = getDrugInventoryMeta(drug);
    return meta.lowStock || meta.outOfStock || meta.expired || meta.expiringSoon;
  }).length;
  const todayRevenue = state.invoices
    .filter(invoice => invoice.date === todayIso && invoice.status === 'settled')
    .reduce((sum, invoice) => sum + (invoice.total || 0), 0);
  const unbilledChargesTotal = state.unbilledCharges
    .filter(charge => charge.status === 'pending')
    .reduce((sum, charge) => sum + (charge.amount || 0), 0);
  const summaryTotals = dashboardAnalytics?.totals;

  const topCards = [
    { title: 'Total\nPatients', value: String(summaryTotals?.patients ?? state.patients.length), badgeText: `${summaryTotals?.appointmentsToday ?? todayAppointments.length} visits today`, badgeType: (summaryTotals?.appointmentsToday ?? todayAppointments.length) ? 'up' : 'minus', Icon: UsersIcon },
    { title: "Today's\nAppointments", value: String(summaryTotals?.appointmentsToday ?? todayAppointments.length), badgeText: (summaryTotals?.appointmentsToday ?? todayAppointments.length) ? 'Active day' : 'No visits', badgeType: (summaryTotals?.appointmentsToday ?? todayAppointments.length) ? 'up' : 'minus', Icon: Calendar },
    { title: 'Lab Orders', value: String(summaryTotals?.labOrders ?? state.labOrders.length), badgeText: `${summaryTotals?.labPending ?? labPending} pending`, badgeType: (summaryTotals?.labPending ?? labPending) ? 'up' : 'minus', Icon: FlaskConical },
    { title: 'Pharmacy\nAlerts', value: String(summaryTotals?.pharmacyAlerts ?? pharmacyAlerts), badgeText: (summaryTotals?.pharmacyAlerts ?? pharmacyAlerts) ? 'Restock needed' : 'Stock healthy', badgeType: (summaryTotals?.pharmacyAlerts ?? pharmacyAlerts) ? 'up' : 'minus', Icon: Pill },
    { title: "Today's\nRevenue", value: formatCompactCurrency(summaryTotals?.revenueToday ?? todayRevenue), badgeText: (summaryTotals?.revenueToday ?? todayRevenue) ? 'Collected today' : 'No collections', badgeType: (summaryTotals?.revenueToday ?? todayRevenue) ? 'up' : 'minus', Icon: Banknote },
    { title: 'Un Billed\nCharges', value: formatCompactCurrency(summaryTotals?.unbilledChargesTotal ?? unbilledChargesTotal), badgeText: (summaryTotals?.unbilledChargesTotal ?? unbilledChargesTotal) ? 'Awaiting billing' : 'Cleared', badgeType: (summaryTotals?.unbilledChargesTotal ?? unbilledChargesTotal) ? 'minus' : 'up', Icon: ClipboardList }
  ];

  // ==========================================
  // DASHBOARD 2: REVENUE SPLIT (Stacked Bars)
  // ==========================================
  type SegmentId = 'Consultations' | 'Labs' | 'Pharmacy' | 'Others';
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isRevenueFilterOpen, setIsRevenueFilterOpen] = useState(false);
  const [visibleRevenueSeries, setVisibleRevenueSeries] = useState<Record<SegmentId, boolean>>({
    Consultations: true,
    Labs: true,
    Pharmacy: true,
    Others: true,
  });
  const revenueFilterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!revenueFilterRef.current?.contains(event.target as Node)) {
        setIsRevenueFilterOpen(false);
        setIsRevenueDateOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const categories: Array<{ id: SegmentId; name: string; color: string }> = [
    { id: 'Consultations', name: 'Consultations', color: '#26C6DA' }, 
    { id: 'Labs', name: 'Labs', color: '#42A5F5' },                   
    { id: 'Pharmacy', name: 'Pharmacy', color: '#3F51B5' },
    { id: 'Others', name: 'Others', color: '#90E8EF' }            
  ];

  const barData = useMemo<RevenueBucket[]>(() => {
    const today = startOfDay(new Date());
    const settledInvoices = state.invoices.filter((invoice) => invoice.status === 'settled');
    const parsedInvoiceDates = settledInvoices
      .map((invoice) => ({ invoice, date: parseDateValue(invoice.date) }))
      .filter((entry): entry is { invoice: typeof settledInvoices[number]; date: Date } => !!entry.date);

    const earliestInvoiceDate = parsedInvoiceDates.length
      ? parsedInvoiceDates.reduce((earliest, current) => (current.date < earliest ? current.date : earliest), parsedInvoiceDates[0].date)
      : today;

    const makeBucket = (start: Date, end: Date, label: string, title: string) => {
      const segments = categories.map((category) => {
        let total = 0;
        parsedInvoiceDates.forEach(({ invoice, date }) => {
          if (date < start || date >= end) return;
          invoice.items.forEach((item) => {
            if (category.id === 'Consultations' && item.sourceType === 'consultation') total += item.amount || 0;
            else if (category.id === 'Labs' && item.sourceType === 'lab') total += item.amount || 0;
            else if (category.id === 'Pharmacy' && item.sourceType === 'pharmacy') total += item.amount || 0;
            else if (category.id === 'Others' && !['consultation', 'lab', 'pharmacy'].includes(item.sourceType)) total += item.amount || 0;
          });
        });
        return total;
      });

      return { label, title, segments };
    };

    if (selectedRevenueRange === 'Last 7 Days') {
      const start = addDays(today, -6);
      return Array.from({ length: 7 }, (_, index) => {
        const bucketStart = addDays(start, index);
        const bucketEnd = addDays(bucketStart, 1);
        return makeBucket(
          bucketStart,
          bucketEnd,
          formatDateLabel(bucketStart, { weekday: 'short' }),
          formatDateLabel(bucketStart, { day: 'numeric', month: 'short', year: 'numeric' })
        );
      });
    }

    if (selectedRevenueRange === 'Monthly') {
      const start = startOfMonth(addMonths(today, -11));
      return Array.from({ length: 12 }, (_, index) => {
        const bucketStart = addMonths(start, index);
        const bucketEnd = addMonths(bucketStart, 1);
        return makeBucket(
          bucketStart,
          bucketEnd,
          formatDateLabel(bucketStart, { month: 'short' }),
          formatDateLabel(bucketStart, { month: 'long', year: 'numeric' })
        );
      });
    }

    if (selectedRevenueRange === 'Quarterly') {
      const currentQuarterStartMonth = Math.floor(today.getMonth() / 3) * 3;
      const currentQuarterStart = new Date(today.getFullYear(), currentQuarterStartMonth, 1);
      const start = addMonths(currentQuarterStart, -9);
      return Array.from({ length: 4 }, (_, index) => {
        const bucketStart = addMonths(start, index * 3);
        const bucketEnd = addMonths(bucketStart, 3);
        const quarter = Math.floor(bucketStart.getMonth() / 3) + 1;
        return makeBucket(
          bucketStart,
          bucketEnd,
          `Q${quarter}`,
          `Q${quarter} ${bucketStart.getFullYear()}`
        );
      });
    }

    const startYear = earliestInvoiceDate.getFullYear();
    const currentYear = today.getFullYear();
    return Array.from({ length: Math.max(currentYear - startYear + 1, 1) }, (_, offset) => {
      const bucketStart = new Date(startYear + offset, 0, 1);
      const bucketEnd = new Date(startYear + offset + 1, 0, 1);
      return makeBucket(
        bucketStart,
        bucketEnd,
        String(bucketStart.getFullYear()),
        String(bucketStart.getFullYear())
      );
    });
  }, [categories, selectedRevenueRange, state.invoices]);

  const formatRevenueSplitTotal = (value: number) => formatCompactCurrency(value);

  const VIEW_WIDTH = 1000;
  const VIEW_HEIGHT = 320;
  const CHART_TOP = 44;
  const BASELINE = 262; 
  const SEGMENT_GAP = 4; 
  const COL_X_START = 60;
  const revenueInnerWidth = VIEW_WIDTH - 120;
  const revenueBarGap = barData.length > 18 ? 8 : barData.length > 12 ? 12 : 18;
  const BAR_WIDTH = Math.max(14, Math.min(68, (revenueInnerWidth - revenueBarGap * Math.max(barData.length - 1, 0)) / Math.max(barData.length, 1)));
  const COL_SPACING = barData.length > 1 ? (revenueInnerWidth - BAR_WIDTH) / (barData.length - 1) : 0;

  const maxVisibleRevenueSegments = Math.max(
    ...barData.map((day) =>
      categories.filter((category, idx) => visibleRevenueSeries[category.id] && day.segments[idx] > 0).length
    ),
    0
  );
  const maxRevenueStack = Math.max(
    ...barData.map((day) =>
      day.segments.reduce((sum, value, idx) => sum + (visibleRevenueSeries[categories[idx].id] ? value : 0), 0)
    ),
    0
  );
  const revenueChartHeight = BASELINE - CHART_TOP;
  const scaleSpace = revenueChartHeight - Math.max(0, maxVisibleRevenueSegments - 1) * SEGMENT_GAP;
  const revenueScale = maxRevenueStack > 0 ? Math.max(scaleSpace / maxRevenueStack, 0) : 0;

  const barLayout = useMemo(() => {
    return barData.map((d, i) => {
      const x = COL_X_START + (i * COL_SPACING);
      let currentY = BASELINE;
      const visibleSegments = categories
        .map((cat, idx) => ({ id: cat.id, color: cat.color, value: d.segments[idx] }))
        .filter((segment) => visibleRevenueSeries[segment.id] && segment.value > 0);
      const segments = [...visibleSegments].reverse().map((segment) => {
        const h = segment.value * revenueScale;
        const yBot = currentY;
        const yTop = currentY - h;
        currentY = yTop - SEGMENT_GAP;
        return { id: segment.id, value: segment.value, height: h, yTop, yBottom: yBot, color: segment.color };
      });
      const total = visibleSegments.reduce((sum, segment) => sum + segment.value, 0);
      return { ...d, x, segments, total, totalLabel: formatRevenueSplitTotal(total) };
    });
  }, [BASELINE, barData, categories, revenueScale, visibleRevenueSeries]);
  const mobileRevenueInsight = barLayout.reduce<{ label: string; total: number } | null>((best, col) => {
    if (!best || col.total > best.total) {
      return { label: col.title, total: col.total };
    }
    return best;
  }, null);

  // ==========================================
  // DASHBOARD 1: REVENUE PERFORMANCE (Line Chart)
  // ==========================================
  type RevenueTimeframe = 'Today' | 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';
  type RevenueLineData = { values: number[]; rawValues: number[]; labels: string[]; total: string; lastTarget: string; target: string };
  const [lineTimeframe, setLineTimeframe] = useState<RevenueTimeframe>('Monthly');
  const [lineTimeframeOpen, setLineTimeframeOpen] = useState(false);
  const [lineTargetMenuOpen, setLineTargetMenuOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(() => {
    const monthIdx = new Date().getMonth();
    return Math.min(Math.max(monthIdx, 0), 11);
  }); 
  
  const lineSettings = {
    smoothness: 0.34,
    strokeWidth: 3,
    primaryColor: brandPrimary,
    secondaryColor: brandAccent,
  };

  const lineDataSets: Record<RevenueTimeframe, RevenueLineData> = useMemo(() => {
    const sumSettledInvoices = (start: Date, end: Date) =>
      state.invoices
        .filter(invoice => invoice.status === 'settled' && isDateInRange(invoice.date, { start, end }))
        .reduce((sum, invoice) => sum + (invoice.total || 0), 0);

    const toChartValues = (rawValues: number[]) => {
      const maxValue = Math.max(...rawValues, 0);
      if (maxValue <= 0) return rawValues.map(() => 0);
      return rawValues.map(value => Math.round((value / maxValue) * 100));
    };

    const buildSeries = (labels: string[], rawValues: number[], previousTotal: number): RevenueLineData => {
      const total = rawValues.reduce((sum, value) => sum + value, 0);
      const baselineTarget = Math.max(total, previousTotal);
      return {
        labels,
        values: toChartValues(rawValues),
        rawValues,
        total: formatCompactCurrency(total),
        lastTarget: formatCompactCurrency(previousTotal),
        target: formatCompactCurrency(baselineTarget > 0 ? baselineTarget * 1.05 : 0),
      };
    };

    const now = new Date();
    const today = startOfDay(now);
    const tomorrow = addDays(today, 1);
    const yesterday = addDays(today, -1);

    const weekStart = addDays(today, -today.getDay());
    const previousWeekStart = addDays(weekStart, -7);
    const weeklyLabels = Array.from({ length: 7 }, (_, index) =>
      addDays(weekStart, index).toLocaleDateString('en-US', { weekday: 'short' })
    );
    const weeklyRaw = Array.from({ length: 7 }, (_, index) => {
      const start = addDays(weekStart, index);
      return sumSettledInvoices(start, addDays(start, 1));
    });

    const year = now.getFullYear();
    const monthlyLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyRaw = monthlyLabels.map((_, monthIndex) => {
      const start = new Date(year, monthIndex, 1);
      const end = new Date(year, monthIndex + 1, 1);
      return sumSettledInvoices(start, end);
    });

    const quarterlyLabels = ['Q1', 'Q2', 'Q3', 'Q4'];
    const quarterlyRaw = quarterlyLabels.map((_, quarterIndex) => {
      const startMonth = quarterIndex * 3;
      const start = new Date(year, startMonth, 1);
      const end = new Date(year, startMonth + 3, 1);
      return sumSettledInvoices(start, end);
    });

    const yearlyLabels = Array.from({ length: 6 }, (_, index) => String(year - 5 + index));
    const yearlyRaw = yearlyLabels.map((label) => {
      const labelYear = Number(label);
      return sumSettledInvoices(new Date(labelYear, 0, 1), new Date(labelYear + 1, 0, 1));
    });

    return {
      Today: buildSeries(['Today'], [sumSettledInvoices(today, tomorrow)], sumSettledInvoices(yesterday, today)),
      Weekly: buildSeries(weeklyLabels, weeklyRaw, sumSettledInvoices(previousWeekStart, weekStart)),
      Monthly: buildSeries(monthlyLabels, monthlyRaw, sumSettledInvoices(new Date(year - 1, 0, 1), new Date(year, 0, 1))),
      Quarterly: buildSeries(quarterlyLabels, quarterlyRaw, sumSettledInvoices(new Date(year - 1, 0, 1), new Date(year, 0, 1))),
      Yearly: buildSeries(yearlyLabels, yearlyRaw, sumSettledInvoices(new Date(year - 6, 0, 1), new Date(year - 5, 0, 1))),
    };
  }, [state.invoices, selectedDates, appliedCustomRanges]);

  const timeframeLabelMap: Record<RevenueTimeframe, { lastTarget: string; currentTarget: string }> = {
    Today: { lastTarget: 'Yesterday Target', currentTarget: 'Today Target' },
    Weekly: { lastTarget: 'Last Week Target', currentTarget: 'This Week Target' },
    Monthly: { lastTarget: 'Last Month Target', currentTarget: 'This Month Target' },
    Quarterly: { lastTarget: 'Last Quarter Target', currentTarget: 'This Quarter Target' },
    Yearly: { lastTarget: 'Last Year Target', currentTarget: 'This Year Target' },
  };

  const [lineTargets, setLineTargets] = useState<Record<RevenueTimeframe, string>>({
    Today: '',
    Weekly: '',
    Monthly: '',
    Quarterly: '',
    Yearly: '',
  });

  useEffect(() => {
    setLineTargets({
      Today: lineDataSets.Today.target,
      Weekly: lineDataSets.Weekly.target,
      Monthly: lineDataSets.Monthly.target,
      Quarterly: lineDataSets.Quarterly.target,
      Yearly: lineDataSets.Yearly.target,
    });
  }, [lineDataSets]);

  const currentLine = lineDataSets[lineTimeframe];
  const currentLineTarget = lineTargets[lineTimeframe] || currentLine.target;
  const currentLabels = timeframeLabelMap[lineTimeframe];
  const activeLineRawValue = currentLine.rawValues[activeIdx] ?? 0;
  
  const getX = (index: number, length: number) => ((index + 0.5) / length) * 1000;
  const getPath = (values: number[], smoothness: number) => {
    const height = 140;
    const length = values.length;
    const points = values.map((v, i) => ({ x: getX(i, length), y: height - (v / 100) * height }));
    let pathString = `M ${points[0].x} ${points[0].y}`;
    if (points.length > 1) {
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const cp1x = p0.x + (p1.x - p0.x) * smoothness;
        const cp2x = p0.x + (p1.x - p0.x) * (1 - smoothness);
        pathString += ` C ${cp1x} ${p0.y}, ${cp2x} ${p1.y}, ${p1.x} ${p1.y}`;
      }
    }
    return pathString;
  };

  const linePath = useMemo(() => getPath(currentLine.values, lineSettings.smoothness), [currentLine]);
  const xPos = getX(activeIdx, currentLine.labels.length);
  const activeValue = currentLine.values[activeIdx] ?? 0;
  const cyPos = 140 - (activeValue / 100) * 140;

  const handleLineMouseMove = (e: React.MouseEvent) => {
    if (!chartContainerRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const index = Math.floor((x / rect.width) * currentLine.labels.length);
    if (index >= 0 && index < currentLine.labels.length) setActiveIdx(index);
  };

  useEffect(() => {
    setActiveIdx((prev) => Math.min(prev, Math.max(currentLine.labels.length - 1, 0)));
  }, [lineTimeframe, currentLine.labels.length]);

  // ==========================================
  // ROW 4: PATIENT CONVERSION
  // ==========================================
  const conversionData = useMemo(() => {
    const range = getFilterRange('patientConv');
    const firstEncounterByPatient = new Map<string, Date>();
    const activePatientsInRange = new Set<string>();

    const registerEncounter = (patientUhid: string | undefined, rawDate?: string) => {
      if (!patientUhid) return;
      const parsed = parseDateValue(rawDate);
      if (!parsed) return;

      const existing = firstEncounterByPatient.get(patientUhid);
      if (!existing || parsed < existing) {
        firstEncounterByPatient.set(patientUhid, parsed);
      }

      if (parsed >= range.start && parsed < range.end) {
        activePatientsInRange.add(patientUhid);
      }
    };

    state.patients.forEach(patient => registerEncounter(patient.uhid, patient.admitDate));
    state.appointments.forEach(appointment => registerEncounter(appointment.uhid, appointment.date));
    state.invoices.forEach(invoice => registerEncounter(invoice.patientUhid, invoice.date));
    state.labOrders.forEach(order => registerEncounter(order.patientUhid, order.date));
    state.pharmacyOrders.forEach(order => registerEncounter(order.patientUhid, order.date));
    state.surgeries.forEach(surgery => registerEncounter(surgery.patientUhid, surgery.date));
    state.unbilledCharges.forEach(charge => registerEncounter(charge.patientUhid, charge.date));

    let newPatients = 0;
    let returningPatients = 0;

    activePatientsInRange.forEach((patientUhid) => {
      const firstEncounter = firstEncounterByPatient.get(patientUhid);
      if (firstEncounter && firstEncounter >= range.start) {
        newPatients += 1;
      } else {
        returningPatients += 1;
      }
    });

    const total = newPatients + returningPatients;
    return [
      { id: 'new', name: 'New Patients', value: newPatients, share: total ? ((newPatients / total) * 100).toFixed(1) : '0.0', color: '#0EA5E9' },
      { id: 'returning', name: 'Returning Patients', value: returningPatients, share: total ? ((returningPatients / total) * 100).toFixed(1) : '0.0', color: '#8B5CF6' },
    ];
  }, [appliedCustomRanges, selectedDates, state.appointments, state.invoices, state.labOrders, state.patients, state.pharmacyOrders, state.surgeries, state.unbilledCharges]);
  const conversionFollowUps = useMemo(() => {
    const range = getFilterRange('patientConv');
    const returningPatientIds = new Set<string>();
    const firstEncounterByPatient = new Map<string, Date>();

    const registerEncounter = (patientUhid: string | undefined, rawDate?: string) => {
      if (!patientUhid) return;
      const parsed = parseDateValue(rawDate);
      if (!parsed) return;
      const existing = firstEncounterByPatient.get(patientUhid);
      if (!existing || parsed < existing) {
        firstEncounterByPatient.set(patientUhid, parsed);
      }
    };

    state.patients.forEach(patient => registerEncounter(patient.uhid, patient.admitDate));
    state.appointments.forEach(appointment => registerEncounter(appointment.uhid, appointment.date));
    state.invoices.forEach(invoice => registerEncounter(invoice.patientUhid, invoice.date));
    state.labOrders.forEach(order => registerEncounter(order.patientUhid, order.date));
    state.pharmacyOrders.forEach(order => registerEncounter(order.patientUhid, order.date));
    state.surgeries.forEach(surgery => registerEncounter(surgery.patientUhid, surgery.date));
    state.unbilledCharges.forEach(charge => registerEncounter(charge.patientUhid, charge.date));

    firstEncounterByPatient.forEach((firstEncounter, patientUhid) => {
      if (firstEncounter < range.start) returningPatientIds.add(patientUhid);
    });

    return state.appointments.filter(appointment =>
      returningPatientIds.has(appointment.uhid) && isDateInRange(appointment.date, range)
    ).length;
  }, [appliedCustomRanges, selectedDates, state.appointments, state.invoices, state.labOrders, state.patients, state.pharmacyOrders, state.surgeries, state.unbilledCharges]);
  const conversionSignalLabel =
    conversionData[1].value > conversionData[0].value ? 'Retention stays ahead of acquisition'
      : conversionData[1].value < conversionData[0].value ? 'New patient acquisition leads'
        : 'New and returning are balanced';
  const conversionDirectionLabel =
    conversionData[1].value > conversionData[0].value ? 'Return Led'
      : conversionData[1].value < conversionData[0].value ? 'New Led'
        : 'Balanced';
  const conversionStrengthLabel =
    conversionData[0].value + conversionData[1].value === 0 ? 'No Data'
      : Math.abs(conversionData[1].value - conversionData[0].value) <= 1 ? 'Balanced'
        : 'Strong';

  const convRadius = 40;
  const convCircumference = 2 * Math.PI * convRadius; 
  let convOffset = 0;
  const convSegments = conversionData.map((data) => {
    const strokeLength = (parseFloat(data.share) / 100) * convCircumference;
    const segment = {
      ...data,
      dashArray: `${strokeLength} ${convCircumference}`,
      dashOffset: -convOffset
    };
    convOffset += strokeLength;
    return segment;
  });

  // ==========================================
  // ROW 5: PAYMENT MIX DATA
  // ==========================================
  const formatMixValue = (value: number) => `${INR_SYMBOL}${Math.round(value / 1000)}K`;
  const formatLakh = (value: number) => `${INR_SYMBOL}${(value / 100000).toFixed(2)}L`;
  const paymentMixData = useMemo(() => {
    const range = getFilterRange('paymentMix');
    const rows = [
      { id: 'upi', name: 'UPI / Wallets', value: 0, color: '#1D9BEF', icon: 'qr_code_2', isDigital: true },
      { id: 'cards', name: 'Credit / Debit Card', value: 0, color: '#7C5CE6', icon: 'credit_card', isDigital: true },
      { id: 'cash', name: 'Cash', value: 0, color: '#42B899', icon: 'account_balance_wallet', isDigital: false },
      { id: 'bank', name: 'Bank Transfer', value: 0, color: '#E8A03F', icon: 'account_balance', isDigital: true },
      { id: 'cheque', name: 'Cheque / Other', value: 0, color: '#EF4B6B', icon: 'payments', isDigital: false },
    ];

    const classifyPaymentMethod = (rawMethod?: string) => {
      const method = String(rawMethod || '').trim().toLowerCase();
      if (!method) return 'cheque';
      if (method.includes('upi') || method.includes('gpay') || method.includes('phonepe') || method.includes('wallet')) return 'upi';
      if (method.includes('card') || method.includes('credit') || method.includes('debit')) return 'cards';
      if (method.includes('cash')) return 'cash';
      if (method.includes('bank') || method.includes('transfer') || method.includes('neft') || method.includes('rtgs') || method.includes('imps')) return 'bank';
      return 'cheque';
    };

    state.invoices.forEach((invoice) => {
      if (invoice.status !== 'settled' || !isDateInRange(invoice.date, range)) return;
      const row = rows.find(item => item.id === classifyPaymentMethod(invoice.paymentMethod));
      if (row) row.value += invoice.total || 0;
    });

    state.ledgerTransactions.forEach((transaction) => {
      if (transaction.type !== 'payment' || !isDateInRange(transaction.date, range)) return;
      const row = rows.find(item => item.id === classifyPaymentMethod(transaction.paymentMethod));
      if (row) row.value += transaction.amount || 0;
    });

    const total = rows.reduce((sum, row) => sum + row.value, 0);
    return rows.map((row) => ({
      ...row,
      percent: total ? Number(((row.value / total) * 100).toFixed(1)) : 0,
      formattedValue: formatMixValue(row.value),
    }));
  }, [appliedCustomRanges, selectedDates, state.invoices, state.ledgerTransactions]);
  const totalDigitalValue = paymentMixData.filter((item) => item.isDigital).reduce((acc, curr) => acc + curr.value, 0);
  const topChannel = paymentMixData.reduce((prev, current) => (prev.value > current.value ? prev : current), paymentMixData[0]);

  const departmentRows = useMemo(() => {
    const nonPerformanceDepartments = new Set([
      'laboratory',
      'lab',
      'pathology',
      'diagnostics',
      'diagnostic',
      'radiology',
      'pharmacy',
      'hr',
      'human resources',
      'maintenance',
      'billing',
      'cashier',
      'front desk',
      'reception',
      'administration',
      'admin',
      'accounts',
      'finance',
    ]);
    const presentStatuses = new Set(['Present', 'Late', 'Overtime', 'Half Day']);
    const accentColors = ['bg-blue-400', 'bg-emerald-400', 'bg-indigo-400', 'bg-amber-400', 'bg-rose-400', 'bg-cyan-400', 'bg-fuchsia-400', 'bg-orange-400'];

    const canonicalDepartmentName = (name?: string) => {
      const normalized = String(name || '').trim().toLowerCase();
      if (!normalized || nonPerformanceDepartments.has(normalized)) return null;
      if (['surgery', 'general surgery', 'operation theatre', 'ot'].includes(normalized)) return 'General Surgery';
      if (['ortho', 'orthopaedics', 'orthopedics', 'orthopedic'].includes(normalized)) return 'Orthopedics';
      if (['pediatric', 'paediatric', 'paediatrics', 'pediatrics'].includes(normalized)) return 'Pediatrics';
      if (['obgyn', 'obstetrics', 'obstetrics & gynecology', 'obstetrics and gynecology', 'gynaecology', 'gynecology'].includes(normalized)) return 'OBGYN';
      if (normalized === 'er' || normalized === 'emergency department') return 'Emergency';
      if (normalized === 'critical care') return 'ICU';
      return String(name || '').trim();
    };

    const clinicalRolePattern = /doctor|surgeon|consultant|physician|pediatric|paediatric|ortho|emergency|icu|nurse|clinical|medical officer|anesthetist|anaesthetist/i;
    const isClinicalDepartmentName = (name?: string) => {
      const normalized = String(name || '').trim().toLowerCase();
      if (!normalized || nonPerformanceDepartments.has(normalized)) return false;
      return /medicine|surgery|pediatric|paediatric|ortho|emergency|icu|cardio|neuro|gastro|ent|derma|dental|opd|obgyn|gynaec|gynec|oncology|urology|nephro|pulmo|clinical|anesthesia|anaesthesia/.test(normalized);
    };

    const clinicalDepartmentMap = new Map<string, { name: string }>();
    state.departments
      .filter(dept => dept.status === 'Active' && (dept.type === 'Clinical' || isClinicalDepartmentName(dept.name)))
      .forEach(dept => {
        const canonicalName = canonicalDepartmentName(dept.name);
        if (canonicalName) clinicalDepartmentMap.set(canonicalName, { name: canonicalName });
      });

    state.staff
      .filter(member => member.status !== 'archived')
      .forEach(member => {
        const canonicalName = canonicalDepartmentName(member.department);
        if (!canonicalName) return;
        if (clinicalDepartmentMap.has(canonicalName)) return;
        if (isClinicalDepartmentName(canonicalName) || clinicalRolePattern.test(`${member.role || ''} ${member.designation || ''}`)) {
          clinicalDepartmentMap.set(canonicalName, { name: canonicalName });
        }
      });

    const clinicalDepartments = Array.from(clinicalDepartmentMap.values());
    const clinicalDepartmentNames = new Set(clinicalDepartments.map(dept => dept.name));
    const settledInvoiceItems = state.invoices
      .filter(invoice => invoice.status === 'settled')
      .flatMap(invoice => invoice.items.map(item => ({ invoice, item })));

    const getStaffDepartment = (staffId?: string, staffName?: string) => {
      const staff = state.staff.find(member => member.id === staffId || member.name === staffName);
      const canonicalName = canonicalDepartmentName(staff?.department);
      return canonicalName && clinicalDepartmentNames.has(canonicalName) ? canonicalName : null;
    };

    const getAttendanceForStaffIds = (staffIds: Set<string>) => {
      const attendanceEntries = state.attendance.filter(row => staffIds.has(row.staffId));
      const presentEntries = attendanceEntries.filter(row => presentStatuses.has(row.status)).length;
      return attendanceEntries.length ? Math.round((presentEntries / attendanceEntries.length) * 100) : 0;
    };

    const resolveClinicalRevenueDepartment = (entry: typeof settledInvoiceItems[number]) => {
      const { invoice, item } = entry;

      if (item.sourceType === 'consultation') {
        const appointment = state.appointments.find(candidate => {
          const samePatient = candidate.uhid === invoice.patientUhid || candidate.patientId === invoice.patientUhid;
          const sameDate = candidate.date === invoice.date;
          return samePatient && sameDate;
        });
        return getStaffDepartment(appointment?.doctorStaffId, appointment?.doctor);
      }

      if (item.sourceType === 'surgery') {
        const surgery = state.surgeries.find(candidate => {
          const sameSource = item.sourceId && candidate.id === item.sourceId;
          const samePatient = candidate.patientUhid === invoice.patientUhid;
          const sameDate = candidate.date === invoice.date;
          return sameSource || (samePatient && sameDate);
        });
        return getStaffDepartment(surgery?.surgeonStaffId, surgery?.surgeon) || (clinicalDepartmentNames.has('General Surgery') ? 'General Surgery' : null);
      }

      return null;
    };

    const getOrderDepartment = (doctorStaffId?: string, doctorName?: string) =>
      getStaffDepartment(doctorStaffId, doctorName);

    const clinicalRevenueByDepartment = settledInvoiceItems.reduce<Record<string, number>>((acc, entry) => {
      const departmentName = resolveClinicalRevenueDepartment(entry);
      if (!departmentName) return acc;
      acc[departmentName] = (acc[departmentName] || 0) + (entry.item.amount || 0);
      return acc;
    }, {});

    const clinicalRows = clinicalDepartments.map((dept, idx) => {
      const staffCount = state.staff.filter(member => canonicalDepartmentName(member.department) === dept.name && member.status !== 'archived').length;
      const appointments = state.appointments.filter(
        appointment => getStaffDepartment(appointment.doctorStaffId, appointment.doctor) === dept.name
      );
      const surgeries = state.surgeries.filter(surgery => {
        const surgeonDepartment = getStaffDepartment(surgery.surgeonStaffId, surgery.surgeon);
        return surgeonDepartment === dept.name || (!surgeonDepartment && dept.name === 'General Surgery');
      });
      const pharmacyOrders = state.pharmacyOrders.filter(order => getOrderDepartment(order.doctorStaffId || order.doctorId, undefined) === dept.name);
      const dispensedPharmacyOrders = pharmacyOrders.filter(order => String(order.status || '').toLowerCase() === 'dispensed');
      const labOrders = state.labOrders.filter(order => getOrderDepartment(order.doctorStaffId || order.doctorId, undefined) === dept.name);
      const publishedLabOrders = labOrders.filter(order => isLabOrderPublished(order));
      const completedAppointments = appointments.filter(appointment => ['completed', 'consulted'].includes(String(appointment.status || '').toLowerCase()));
      const completedSurgeries = surgeries.filter(surgery => String(surgery.status || '').toLowerCase() === 'completed');
      const inflow = appointments.length + surgeries.length + pharmacyOrders.length + labOrders.length;
      const output = completedAppointments.length + completedSurgeries.length + dispensedPharmacyOrders.length + publishedLabOrders.length;
      const conversion = inflow ? Math.round((output / inflow) * 100) : 0;
      const staffIds = new Set(state.staff.filter(member => canonicalDepartmentName(member.department) === dept.name).map(member => member.id));
      const attendance = getAttendanceForStaffIds(staffIds);
      const revenue = clinicalRevenueByDepartment[dept.name] || 0;
      return {
        name: dept.name,
        summary: 'Performance Summary',
        staff: String(staffCount),
        appointments: appointments.length,
        surgeries: surgeries.length,
        inflow,
        output,
        attendance,
        surgeryConversion: appointments.length ? Math.round((surgeries.length / appointments.length) * 100) : 0,
        pharmacyConversion: pharmacyOrders.length ? Math.round((dispensedPharmacyOrders.length / pharmacyOrders.length) * 100) : 0,
        labConversion: labOrders.length ? Math.round((publishedLabOrders.length / labOrders.length) * 100) : 0,
        conversionLabel: 'Ops',
        conversionValue: `${conversion}%`,
        revenueAmount: revenue,
        revenue: `${INR_SYMBOL}${revenue.toLocaleString('en-IN')}`,
        color: accentColors[idx % accentColors.length],
      };
    });

    return clinicalRows
      .sort((a, b) => b.revenueAmount - a.revenueAmount || Number(b.appointments) - Number(a.appointments) || a.name.localeCompare(b.name))
      .slice(0, 12);
  }, [state.appointments, state.attendance, state.departments, state.invoices, state.labOrders, state.pharmacyOrders, state.staff, state.surgeries]);

  const dashboardDepartmentStats = {
    active: departmentRows.length,
    appointments: departmentRows.reduce((sum, row) => sum + Number(row.appointments || 0), 0),
    surgeries: departmentRows.reduce((sum, row) => sum + Number(row.surgeries || 0), 0),
    inflow: departmentRows.reduce((sum, row) => sum + Number(row.inflow || 0), 0),
    output: departmentRows.reduce((sum, row) => sum + Number(row.output || 0), 0),
    revenue: departmentRows.reduce((sum, row) => sum + row.revenueAmount, 0),
  };

  return (
    <div className="w-full h-full flex flex-col gap-[var(--vanta-header-margin,10px)] font-sans">
      <div className="w-full flex flex-col gap-[var(--vanta-header-margin,10px)]">

        {/* ========================================== */}
        {/* ROW 1: Top Stat Cards                      */}
        {/* ========================================== */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-[var(--vanta-header-margin,10px)]">
          {topCards.map((card, idx) => (
            <div 
              key={idx} 
              className="group bg-white rounded-xl border border-slate-200/60 p-5 pl-7 relative overflow-hidden flex-1 flex flex-col shadow-sm snap-start cursor-pointer transition-all duration-300 ease-out h-40"
            >
              <div className="absolute -right-4 -bottom-6 text-slate-100 opacity-60 pointer-events-none group-hover:scale-125 transition-transform duration-700 ease-in-out">
                <card.Icon size={140} strokeWidth={1.5} />
              </div>
              <div className="flex justify-between items-start relative z-10 mb-4">
                <h3 className="text-[#64748B] font-medium text-[14px] leading-snug whitespace-pre-line group-hover:text-slate-800 transition-colors">
                  {card.title}
                </h3>
                <div className="flex items-center gap-1.5 bg-[#F1F5F9] text-[#334155] px-2.5 py-1.5 rounded-full text-[10px] font-bold">
                  {card.badgeType === 'up' ? <TrendingUp size={14} className="text-[#64748B]" /> : <Minus size={14} className="text-[#64748B]" />}
                  {card.badgeText}
                </div>
              </div>
              <div className="mt-auto relative z-10">
                <p className="text-[32px] font-bold text-[#0F172A] tracking-tight leading-none group-hover:scale-[1.02] origin-left transition-transform duration-300">
                  {card.value}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* ========================================== */}
        {/* ROW 2: Revenue Split                       */}
        {/* ========================================== */}
        <div className="grid grid-cols-1 gap-[var(--vanta-header-margin,10px)]">
          
          <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm p-4 sm:p-6 flex min-h-[560px] flex-col relative z-20">
            <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-start mb-5">
              <div className="flex items-center gap-3 min-w-0">
                <BarChart3 size={20} className="shrink-0 text-[var(--color-primary)]" />
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">Revenue Split</h2>
              </div>
              <div className="flex items-center gap-2 relative z-50 self-start sm:self-auto" ref={revenueFilterRef}>
                <div className="relative">
                  <button
                    onClick={() => {
                      setIsRevenueDateOpen((prev) => !prev);
                      setIsRevenueFilterOpen(false);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-100 text-slate-600 rounded-lg text-[10px] font-bold hover:bg-slate-100 transition-colors"
                  >
                    {selectedRevenueRange}
                    <ChevronDown size={12} className="text-slate-400" />
                  </button>
                  {isRevenueDateOpen && (
                    <div className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] border border-slate-100 p-2 z-[100] w-40 animate-in fade-in zoom-in-95 duration-200">
                      {revenueDateOptions.map((option) => (
                        <button
                          key={option}
                          onClick={() => {
                            setSelectedRevenueRange(option);
                            setIsRevenueDateOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors"
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => {
                    setIsRevenueFilterOpen((prev) => !prev);
                    setIsRevenueDateOpen(false);
                  }}
                  className={`flex items-center gap-1.5 px-2 py-1.5 border rounded-lg transition-colors ${isRevenueFilterOpen ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                  <Filter size={12} className={isRevenueFilterOpen ? 'text-blue-500' : 'text-slate-500'} />
                </button>
                {isRevenueFilterOpen && (
                  <div className="absolute right-0 top-full mt-2 bg-white rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] border border-slate-100 p-5 z-[100] w-[260px] animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex justify-between items-center mb-4">
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Show Series</div>
                      <button onClick={() => setIsRevenueFilterOpen(false)}>
                        <X size={14} className="text-slate-400 hover:text-slate-600" />
                      </button>
                    </div>
                    <div className="space-y-3 mb-4">
                      {categories.map((cat) => {
                        const isOn = visibleRevenueSeries[cat.id];
                        return (
                          <button
                            key={cat.id}
                            onClick={() => setVisibleRevenueSeries((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                            className="w-full flex justify-between items-center rounded-xl px-2 py-1.5 hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={`w-2.5 h-2.5 rounded-full transition-opacity ${isOn ? 'opacity-100' : 'opacity-30'}`} style={{ backgroundColor: cat.color }} />
                              <span className={`text-[12px] font-bold transition-colors ${isOn ? 'text-slate-700' : 'text-slate-400'}`}>{cat.name}</span>
                            </div>
                            <span className={`text-[11px] font-black uppercase tracking-wider ${isOn ? 'text-emerald-600' : 'text-slate-300'}`}>
                              {isOn ? 'On' : 'Off'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-end sm:justify-between mb-6">
              <div className="min-w-0">
                {mobileRevenueInsight && (
                  <p className="mt-2 text-xs font-semibold text-slate-500 sm:hidden">
                    Peak bucket: <span className="text-slate-900">{mobileRevenueInsight.label}</span>
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                {categories.map(cat => (
                  <div key={cat.id} className="flex items-center gap-2 min-w-0">
                    <div className={`w-2 h-2 rounded-full transition-opacity ${visibleRevenueSeries[cat.id] ? 'opacity-100' : 'opacity-30'}`} style={{ backgroundColor: cat.color }} />
                    <span className={`text-[10px] font-bold uppercase tracking-wider transition-colors ${visibleRevenueSeries[cat.id] ? 'text-slate-500' : 'text-slate-300'}`}>{cat.name}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative flex-1 overflow-x-auto overflow-y-visible -mx-2 px-2 sm:mx-0 sm:px-0">
              <div className="relative min-h-[320px] sm:min-h-[360px] min-w-[680px] w-full">
                <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} className="w-full h-full overflow-visible">
                {barLayout.map((col, i) => {
                  if (i === barLayout.length - 1) return null;
                  const nextCol = barLayout[i + 1];
                  return col.segments.map((seg) => {
                    const nSeg = nextCol.segments.find((nextSegment) => nextSegment.id === seg.id);
                    if (!nSeg) return null;
                    const x1 = col.x + BAR_WIDTH;
                    const x2 = nextCol.x;
                    const midX = (x1 + x2) / 2;
                    return (
                      <path
                        key={`bridge-${i}-${seg.id}`}
                        d={`M ${x1} ${seg.yTop} C ${midX} ${seg.yTop}, ${midX} ${nSeg.yTop}, ${x2} ${nSeg.yTop} L ${x2} ${nSeg.yBottom} C ${midX} ${nSeg.yBottom}, ${midX} ${seg.yBottom}, ${x1} ${seg.yBottom} Z`}
                        fill={seg.color}
                        fillOpacity={0.15}
                        className="pointer-events-none"
                      />
                    );
                  });
                })}

                {barLayout.map((col, i) => (
                  <g
                    key={`${col.label}-${i}`}
                    onMouseEnter={() => setHoveredIndex(i)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    className="cursor-pointer"
                  >
                    <text x={col.x + BAR_WIDTH / 2} y={BASELINE + 26} textAnchor="middle" className={`text-sm font-bold transition-colors duration-300 ${hoveredIndex === i ? 'fill-slate-800' : 'fill-slate-400'}`}>{col.label}</text>
                    {col.total > 0 && (
                      <text
                        x={col.x + BAR_WIDTH / 2}
                        y={col.segments.length ? col.segments[col.segments.length - 1].yTop - 14 : BASELINE - 10}
                        textAnchor="middle"
                        className="fill-slate-800 text-lg font-black transition-transform duration-300"
                        style={{ transform: hoveredIndex === i ? 'translateY(-4px)' : 'none' }}
                      >
                        {col.totalLabel}
                      </text>
                    )}
                    {col.segments.map((seg, sIdx) => (
                      <rect
                        key={`${seg.id}-${sIdx}`}
                        x={col.x}
                        y={seg.yTop}
                        width={BAR_WIDTH}
                        height={seg.height}
                        fill={seg.color}
                        rx={8}
                        className="transition-all duration-300 ease-out"
                        style={{
                          filter: hoveredIndex === i ? `brightness(1.1) drop-shadow(0 4px 6px ${seg.color}40)` : 'none',
                          transform: hoveredIndex === i ? 'scaleX(1.04)' : 'none',
                          transformOrigin: `${col.x + BAR_WIDTH / 2}px ${seg.yTop + seg.height / 2}px`
                        }}
                      />
                    ))}
                  </g>
                ))}
                </svg>

                {hoveredIndex !== null && (
                  <div
                    className="absolute hidden md:block bg-white rounded-xl shadow-[0_12px_40px_-10px_rgba(0,0,0,0.2)] p-5 w-[240px] border border-slate-100 z-[100] pointer-events-none transition-all duration-200 animate-in fade-in zoom-in-95"
                    style={{
                      left: `clamp(120px, ${((barLayout[hoveredIndex].x + BAR_WIDTH / 2) / VIEW_WIDTH) * 100}%, calc(100% - 120px))`,
                      top: `clamp(12px, calc(${(((barLayout[hoveredIndex].segments.length ? barLayout[hoveredIndex].segments[barLayout[hoveredIndex].segments.length - 1].yTop : BASELINE) / VIEW_HEIGHT) * 100).toFixed(2)}% - 196px), calc(100% - 196px))`,
                      transform: 'translateX(-50%)',
                    }}
                  >
                    <div className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-4 border-b border-slate-100 pb-3">
                      {barData[hoveredIndex].title} Breakdown
                    </div>
                    <div className="space-y-3 mb-5">
                      {categories
                        .filter((cat) => visibleRevenueSeries[cat.id])
                        .map((cat) => {
                          const categoryIndex = categories.findIndex((item) => item.id === cat.id);
                          const val = barData[hoveredIndex].segments[categoryIndex] ?? 0;
                          return (
                            <div key={cat.id} className="flex justify-between items-center">
                              <div className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                                <span className="text-xs font-bold text-slate-600">{cat.name}</span>
                              </div>
                              <span className="text-xs font-black text-slate-800">{formatRevenueSplitTotal(val)}</span>
                            </div>
                          );
                        })}
                    </div>
                    <div className="pt-4 border-t border-slate-100 flex justify-between items-center bg-slate-50 -mx-5 -mb-5 p-4 rounded-b-[24px]">
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Total</span>
                      <span className="text-[17px] font-black text-slate-900 leading-none">{barLayout[hoveredIndex].totalLabel}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ========================================== */}
        {/* ROW 3: Revenue Performance (Line Chart)    */}
        {/* ========================================== */}
        <div className="w-full bg-white rounded-xl border border-slate-200/60 shadow-sm p-6 z-20 relative min-h-[560px]">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Revenue Performance</h2>
            <div className="flex items-center gap-3">
              {/* Timeframe Dropdown for Chart */}
              <div className="relative">
                <button 
                  onClick={() => { setLineTimeframeOpen(!lineTimeframeOpen); setLineTargetMenuOpen(false); }}
                  className="flex items-center gap-2 bg-[#F8FAFC] hover:bg-slate-100 transition-all rounded-xl px-4 py-2 text-slate-600 text-sm font-semibold border border-slate-100"
                >
                  <BarChart3 size={16} className="text-purple-600" />
                  {lineTimeframe}
                  <ChevronDown size={16} className="text-slate-400" />
                </button>
                {lineTimeframeOpen && (
                  <div className="absolute right-0 top-full mt-2 bg-white rounded-xl shadow-xl border border-slate-100 p-2 z-[100] w-40 animate-in fade-in zoom-in-95 duration-200">
                    {(['Today', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'] as RevenueTimeframe[]).map(opt => (
                      <button 
                        key={opt} 
                        onClick={() => { setLineTimeframe(opt); setLineTimeframeOpen(false); }} 
                        className="w-full text-left px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Targets 3-dot Menu */}
              <div className="relative">
                <button 
                  onClick={() => { setLineTargetMenuOpen(!lineTargetMenuOpen); setLineTimeframeOpen(false); }}
                  className="p-2 bg-[#F8FAFC] hover:bg-slate-100 rounded-xl text-slate-500 border border-slate-100 transition-colors"
                >
                  <MoreHorizontal size={18} />
                </button>
                {lineTargetMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-[280px] bg-white rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] border border-slate-100 p-5 z-[100] animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex justify-between items-center mb-4">
                      <div className="flex items-center gap-2">
                        <Settings2 size={14} className="text-purple-600" />
                        <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">Set Targets</h3>
                      </div>
                      <button onClick={() => setLineTargetMenuOpen(false)} className="text-slate-300 hover:text-slate-500 transition-colors">
                        <X size={16} />
                      </button>
                    </div>
                    <div className="space-y-3">
                      {(['Today', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'] as RevenueTimeframe[]).map((key) => (
                        <div key={key} className="flex flex-col gap-1">
                          <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">{key} Target</label>
                          <input 
                            type="text" 
                            value={lineTargets[key]} 
                            onChange={(e) => setLineTargets((prev) => ({ ...prev, [key]: e.target.value }))}
                            className="w-full bg-[#F8FAFC] border border-slate-100 rounded-lg px-3 py-2.5 text-xs font-bold text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-50 transition-all" 
                          />
                        </div>
                      ))}
                    </div>
                    <button 
                      onClick={() => setLineTargetMenuOpen(false)} 
                      className="w-full mt-4 bg-purple-600 text-white font-black py-2.5 rounded-xl shadow-md hover:bg-purple-700 transition-colors text-[10px] uppercase tracking-widest" 
                    >
                      Save Changes
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div 
            className="relative w-full h-[250px] mb-4 cursor-crosshair"
            onMouseMove={handleLineMouseMove}
            ref={chartContainerRef}
          >
            <svg viewBox="0 0 1000 180" className="absolute inset-0 w-full h-full overflow-visible" preserveAspectRatio="none">
              <defs>
                <linearGradient id="lineStroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={lineSettings.primaryColor} />
                  <stop offset="100%" stopColor={lineSettings.secondaryColor} />
                </linearGradient>
              </defs>
              <path d={linePath} fill="none" stroke="url(#lineStroke)" strokeWidth={lineSettings.strokeWidth} strokeLinecap="round" className="transition-all duration-500 ease-out" />
              <rect x={xPos - 22} y="-8" width="44" height="188" rx="22" fill="#F8FAFC" fillOpacity={0.9} className="transition-all duration-300 ease-out" />
              <circle cx={xPos} cy={cyPos} r="8" fill="white" stroke="url(#lineStroke)" strokeWidth="4" className="transition-all duration-300 shadow-xl" />
              <circle cx={xPos} cy={cyPos} r="3" fill="url(#lineStroke)" className="transition-all duration-300" />
            </svg>
            <div
              className="pointer-events-none absolute z-10 rounded-xl bg-white/95 px-3 py-2 shadow-[0_12px_30px_-12px_rgba(147,51,234,0.45)] ring-1 ring-purple-100 backdrop-blur-sm transition-all duration-300"
              style={{
                left: `clamp(88px, ${(xPos / 1000) * 100}%, calc(100% - 88px))`,
                top: `clamp(8px, calc(${(cyPos / 180) * 100}% - 64px), calc(100% - 64px))`,
                transform: 'translateX(-50%)',
              }}
            >
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-purple-500">{currentLine.labels[activeIdx]}</div>
              <div className="mt-1 text-sm font-black text-slate-900">{formatCompactCurrency(activeLineRawValue)}</div>
            </div>
          </div>

          <div className="grid w-full relative z-10 mb-4" style={{ gridTemplateColumns: `repeat(${currentLine.labels.length}, minmax(0, 1fr))` }}>
            {currentLine.labels.map((lbl, i) => (
              <button
                key={i} 
                className="w-full flex flex-col items-center justify-center gap-2 relative cursor-pointer"
                onMouseEnter={() => setActiveIdx(i)}
                onClick={() => setActiveIdx(i)}
              >
                <span className={`w-2 h-8 rounded-full transition-colors duration-300 ${i === activeIdx ? 'bg-purple-600' : 'bg-purple-200'}`} />
                <span className={`text-[12px] font-bold transition-colors duration-300 ${i === activeIdx ? 'text-purple-600' : 'text-slate-400 hover:text-slate-600'}`}>{lbl}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-5">
              <span className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-500 block mb-2">{currentLabels.lastTarget}</span>
              <span className="text-[34px] font-black text-slate-900 tracking-tighter leading-none">{currentLine.lastTarget}</span>
            </div>

            <div className="rounded-xl border border-purple-100 bg-purple-50/60 p-5 text-center">
              <span className="text-[10px] font-black tracking-[0.2em] uppercase text-purple-600 block mb-2">Total Revenue</span>
              <span className="text-[52px] font-black text-purple-600 tracking-tighter leading-none">{currentLine.total}</span>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-5">
              <div className="flex items-center gap-1.5 mb-2 text-slate-500">
                <Target size={13} />
                <span className="text-[10px] font-black tracking-[0.2em] uppercase">{currentLabels.currentTarget}</span>
              </div>
              <span className="text-[34px] font-black text-slate-900 tracking-tighter leading-none">{currentLineTarget}</span>
            </div>
          </div>
        </div>

        {/* ========================================== */}
        {/* ROW 4: Conversion & Payment Mix */}
        {/* ========================================== */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 w-full relative z-10 items-stretch">
          
          {/* Patient Conversion */}
          <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm p-5 flex flex-col h-full">
            <div className="flex justify-between items-start mb-3">
              <div>
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Patient Conversion</div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">New vs Returning</h2>
              </div>
              <FilterDropdowns id="patientConv" />
            </div>

            <div className="flex flex-1 flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="border border-slate-100 rounded-xl p-2.5 text-center">
                  <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 whitespace-nowrap">Active Patients</div>
                  <div className="text-[30px] font-black text-slate-900 leading-none">{conversionData[0].value + conversionData[1].value}</div>
                </div>
                <div className="border border-slate-100 rounded-xl p-2.5 text-center">
                  <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1 whitespace-nowrap">Return Rate</div>
                  <div className="text-[30px] font-black text-slate-900 leading-none">{conversionData[1].share}%</div>
                </div>
              </div>

              <div className="grid gap-2.5 xl:grid-cols-[minmax(0,180px)_minmax(0,1fr)] xl:items-stretch">
                <div className="flex items-center justify-center border border-slate-100 rounded-2xl bg-slate-50/40 p-5 relative group min-h-[184px]">
                  <div className="relative w-[150px] h-[150px] transition-transform duration-500 group-hover:scale-105">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r={convRadius} fill="none" stroke="#FFFFFF" strokeWidth="18" className="opacity-50" />
                      {convSegments.map((seg, idx) => (
                        <circle
                          key={idx}
                          cx="50"
                          cy="50"
                          r={convRadius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="18"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                          strokeLinecap="round"
                          className="transition-all duration-1000 ease-in-out"
                        />
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-[28px] font-black text-slate-900 tracking-tighter">
                        {Math.round(parseFloat(conversionData[1].share))}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
                  <div className="group border border-slate-100 rounded-2xl p-3.5 bg-white hover:bg-slate-50 transition-all duration-300 shadow-sm hover:shadow-md cursor-pointer flex flex-col justify-between min-h-[88px]">
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex items-center gap-3">
                        <div className="w-3 h-3 rounded-full bg-[#0EA5E9] shadow-[0_0_10px_rgba(14,165,233,0.3)]" />
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">New Patients</span>
                      </div>
                      <div className="px-2 py-1 bg-blue-50 text-[#2563EB] rounded-lg text-[10px] font-black">
                        {conversionData[0].share}%
                      </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[42px] font-black text-slate-900 leading-none tracking-tighter transition-transform duration-300 group-hover:scale-105 origin-left">{conversionData[0].value}</span>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Registrations</span>
                    </div>
                  </div>

                  <div className="group border border-slate-100 rounded-2xl p-3.5 bg-white hover:bg-slate-50 transition-all duration-300 shadow-sm hover:shadow-md cursor-pointer flex flex-col justify-between min-h-[88px]">
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex items-center gap-3">
                        <div className="w-3 h-3 rounded-full bg-[#8B5CF6] shadow-[0_0_10px_rgba(139,92,246,0.3)]" />
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Returning Patients</span>
                      </div>
                      <div className="px-2 py-1 bg-purple-50 text-[#7C3AED] rounded-lg text-[10px] font-black">
                        {conversionData[1].share}%
                      </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[42px] font-black text-slate-900 leading-none tracking-tighter transition-transform duration-300 group-hover:scale-105 origin-left">{conversionData[1].value}</span>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Follow-ups</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border border-slate-100 rounded-xl bg-gradient-to-r from-sky-50/80 via-white to-violet-50/80 px-3.5 py-3">
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div>
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Journey Snapshot</div>
                    <div className="text-xs font-bold text-slate-900">{conversionSignalLabel}</div>
                  </div>
                  <div className="px-2 py-1 rounded-full bg-white/90 text-[10px] font-black text-slate-700 shadow-sm">
                    {conversionData[1].share}% retained
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-white/90 px-2.5 py-2 text-center shadow-sm">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Entry</div>
                    <div className="text-sm font-black text-slate-900 leading-none">{conversionData[0].value}</div>
                    <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1">New</div>
                  </div>
                  <div className="rounded-xl bg-white/90 px-2.5 py-2 text-center shadow-sm">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Repeats</div>
                    <div className="text-sm font-black text-slate-900 leading-none">{conversionFollowUps}</div>
                    <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1">Follow-ups</div>
                  </div>
                  <div className="rounded-xl bg-white/90 px-2.5 py-2 text-center shadow-sm">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Signal</div>
                    <div className="text-sm font-black text-emerald-600 leading-none">{conversionStrengthLabel}</div>
                    <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1">{conversionDirectionLabel}</div>
                  </div>
                </div>
              </div>

              <div className="border border-slate-100 rounded-xl p-3.5 bg-slate-50/30 mt-auto">
                <div className="flex justify-between items-end mb-2.5">
                  <div>
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Comparison</div>
                    <div className="text-xs font-bold text-slate-900">Returning Majority</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Follow-Ups</div>
                    <div className="text-lg font-black text-slate-900 leading-none">{conversionFollowUps}</div>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full flex gap-1 mb-3 overflow-hidden shadow-inner">
                  <div className="h-full bg-[#0EA5E9]" style={{ width: `${conversionData[0].share}%` }} />
                  <div className="h-full bg-[#8B5CF6]" style={{ width: `${conversionData[1].share}%` }} />
                </div>
                <div className="flex gap-2">
                  <div className="flex-1 border border-white bg-white rounded-xl p-2.5 shadow-sm text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">New</div>
                    <div className="text-xs font-black text-slate-900">{conversionData[0].value}</div>
                  </div>
                  <div className="flex-1 border border-white bg-white rounded-xl p-2.5 shadow-sm text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Return</div>
                    <div className="text-xs font-black text-slate-900">{conversionData[1].value}</div>
                  </div>
                  <div className="flex-1 border border-white bg-white rounded-xl p-2.5 shadow-sm text-center">
                    <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1">Avg Visit</div>
                    <div className="text-xs font-black text-slate-900">
                      {conversionData[1].value ? (conversionFollowUps / conversionData[1].value).toFixed(1) : '0.0'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Payment Mix */}
          <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm p-5 flex flex-col h-full">
            <div className="flex justify-between items-start mb-3">
              <div>
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Billing Dependency</div>
                <h2 className="text-lg font-bold text-slate-900 tracking-tight">Payment Mix</h2>
              </div>
              <FilterDropdowns id="paymentMix" />
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-3">
              <div className="border border-slate-100 rounded-xl p-4 text-center bg-blue-50/20">
                <div className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-2">Digital Mix</div>
                <div className="text-xl font-black text-blue-900">{formatLakh(totalDigitalValue)}</div>
              </div>
              <div className="border border-slate-100 rounded-xl p-4 text-center bg-indigo-50/20">
                <div className="text-[9px] font-black text-indigo-400 uppercase tracking-widest mb-2">Top Channel</div>
                <div className="text-sm font-black text-indigo-900 leading-tight">{topChannel.name}</div>
              </div>
            </div>

            <div className="grid flex-1 auto-rows-fr gap-2">
              {paymentMixData.map((item) => {
                return (
                  <div key={item.id} className="border border-slate-100 rounded-xl px-4 py-3.5 bg-white flex flex-col justify-between min-h-[84px]">
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="material-icons-round text-[16px] shrink-0" style={{ color: item.color }}>
                          {item.icon}
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate">{item.name}</span>
                      </div>
                      <div className="text-xs font-black text-slate-900 shrink-0">{item.formattedValue}</div>
                    </div>

                    <div className="mt-2 text-[10px] font-bold text-slate-500">{item.percent}% of total</div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* ========================================== */}
        {/* ROW 5: Department Performance (Data Grid)  */}
        {/* ========================================== */}
        <div className="w-full bg-white rounded-[28px] border border-slate-200/80 shadow-sm p-7 flex flex-col mb-6 overflow-hidden">
          
          <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-7 gap-5">
            <div className="flex gap-5 items-center">
              <div className="w-[88px] h-[88px] bg-teal-50 rounded-[28px] flex items-center justify-center flex-shrink-0 shadow-sm border border-teal-100">
                <Monitor size={30} className="text-emerald-600" />
              </div>
              <div>
                <h2 className="text-[22px] font-black text-slate-900 tracking-tight mb-3 leading-none">Department Performance</h2>
                <div className="flex items-center gap-2">
                  <span className="px-4 py-2 bg-slate-50 border border-slate-200 text-slate-500 rounded-full text-[10px] font-black tracking-[0.18em] uppercase shadow-sm">
                    Scalable Department Operations Panel
                  </span>
                </div>
              </div>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 w-full xl:w-auto">
              {[
                { label: 'Departments', value: String(dashboardDepartmentStats.active), tone: 'bg-slate-50/80' },
                { label: 'Appointments', value: String(dashboardDepartmentStats.appointments), tone: 'bg-emerald-50/30' },
                { label: 'Surgeries', value: String(dashboardDepartmentStats.surgeries), tone: 'bg-orange-50/30' },
                { label: 'Revenue', value: formatCompactCurrency(dashboardDepartmentStats.revenue), tone: 'bg-indigo-50/30' },
              ].map((stat, idx) => (
                <div key={idx} className={`${stat.tone} border border-slate-100 rounded-[22px] px-5 py-4 min-w-[190px] shadow-sm`}>
                  <div className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2 whitespace-nowrap">{stat.label}</div>
                  <div className="text-[22px] font-black text-slate-900 leading-none">{stat.value}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="min-w-[1220px] rounded-[24px] border border-slate-100 overflow-hidden">
              <div className="grid grid-cols-12 gap-4 px-5 py-6 bg-[#F8FAFC] rounded-[24px] border border-slate-100 shadow-sm">
                <div className="col-span-3 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Dept</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Staff</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Appts</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Surgeries</div>
                <div className="col-span-2 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Attendance</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Surg Conv</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Pharm Conv</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em]">Lab Conv</div>
                <div className="col-span-1 text-[12px] font-black text-slate-500 uppercase tracking-[0.14em] text-right">Revenue</div>
              </div>

              <div className="flex flex-col">
                {departmentRows.map((row, idx) => (
                  <div key={idx} className="group grid grid-cols-12 gap-4 px-5 py-16 hover:bg-slate-50/70 transition-colors items-center border-b border-slate-100 last:border-b-0">
                    <div className="col-span-3 flex items-center gap-3">
                      <div className={`w-3.5 h-12 ${row.color} rounded-full group-hover:scale-y-110 transition-transform`} />
                      <div>
                        <div className="text-[16px] font-black text-slate-900 leading-none mb-2">{row.name}</div>
                        <div className="text-[11px] font-black text-slate-400 uppercase tracking-[0.13em]">{row.summary}</div>
                      </div>
                    </div>
                    <div className="col-span-1 text-[16px] font-black text-slate-700">{row.staff}</div>
                    <div className="col-span-1 text-[16px] font-black text-slate-700">{row.appointments}</div>
                    <div className="col-span-1 text-[16px] font-black text-slate-700">{row.surgeries}</div>
                    <div className="col-span-2 flex items-center gap-6">
                      <div className="w-14 h-3 bg-slate-100 rounded-full overflow-hidden shadow-inner flex-shrink-0">
                        <div className="h-full bg-slate-300 rounded-full" style={{ width: `${row.attendance}%` }} />
                      </div>
                      <span className="text-[13px] font-black text-slate-800 w-10">{row.attendance}%</span>
                    </div>
                    <div className="col-span-1">
                      <span className="inline-flex px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-full text-[13px] font-black">
                        {row.surgeryConversion}%
                      </span>
                    </div>
                    <div className="col-span-1">
                      <span className="inline-flex px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-full text-[13px] font-black">
                        {row.pharmacyConversion}%
                      </span>
                    </div>
                    <div className="col-span-1">
                      <span className="inline-flex px-3 py-1.5 bg-violet-50 text-violet-600 rounded-full text-[13px] font-black">
                        {row.labConversion}%
                      </span>
                    </div>
                    <div className="col-span-1 text-right text-[16px] font-black text-slate-800">{row.revenue}</div>
                  </div>
                ))}
                {departmentRows.length === 0 && (
                  <div className="px-5 py-16 text-center text-xs font-bold text-slate-400 uppercase tracking-[0.14em]">
                    No active clinical departments yet
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}









