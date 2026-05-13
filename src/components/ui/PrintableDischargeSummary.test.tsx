import { render, screen } from '@testing-library/react';
import PrintableDischargeSummary from './PrintableDischargeSummary';

vi.mock('../../context/dataStore', () => ({
  resolveHospitalConfig: (hospitalConfig: unknown) => hospitalConfig,
  useDataStore: () => ({
    state: {
      currentUser: { tenantId: 'TNT-TEST' },
      hospitalConfig: {
        name: 'Test Hospital',
        subtitle: 'Discharge Summary',
        address: '123 Test Street',
        phone: '9999999999',
        email: 'care@test.com',
        primaryColor: '#10B981',
      },
    },
  }),
}));

const dischargeData = {
  patientName: 'Ananya Test',
  uhid: 'UH-100',
  wardBed: 'Ward A / Bed 4',
  doctor: 'Dr. Test',
  admitDate: '2026-04-10',
  dischargeDate: '2026-04-19',
  diagnosis: 'Viral fever',
  condition: 'Stable',
  treatmentSummary: 'Observation and hydration',
  medications: 'Paracetamol',
  followUp: 'Review after 5 days',
};

describe('PrintableDischargeSummary', () => {
  beforeEach(() => {
    vi.spyOn(window, 'print').mockImplementation(() => undefined);
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the discharge summary without auto-printing when autoClose is false', () => {
    render(<PrintableDischargeSummary data={dischargeData} autoClose={false} />);

    expect(screen.getByText('Ananya Test')).toBeInTheDocument();
    expect(screen.getByText('Ward A / Bed 4')).toBeInTheDocument();
    expect(screen.getByText('Viral fever')).toBeInTheDocument();
    expect(screen.queryByText('Clinical Document')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Discharge Summary' })).not.toBeInTheDocument();
    expect(window.print).not.toHaveBeenCalled();
    expect(window.close).not.toHaveBeenCalled();
  });

  it('prints and closes automatically when autoClose is true', () => {
    vi.useFakeTimers();

    render(<PrintableDischargeSummary data={dischargeData} autoClose />);
    vi.advanceTimersByTime(500);

    expect(window.print).toHaveBeenCalledTimes(1);
    expect(window.close).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });
});
