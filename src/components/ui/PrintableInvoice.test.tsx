import { render, screen } from '@testing-library/react';
import PrintableInvoice from './PrintableInvoice';

vi.mock('../../context/dataStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../context/dataStore')>();
  return {
    ...actual,
    useDataStore: () => ({
      state: {
        currentUser: {
          tenantName: 'Tenant Print Hospital',
          tenantCode: 'TPH',
        },
        hospitalConfig: {
          name: 'Shishuraksha Hospital',
          hospitalCode: 'SR',
          subtitle: 'Pediatric & Women Care',
          address: '123 Test Street',
          phone: '9999999999',
          email: 'billing@test.com',
          gstin: 'GSTIN-TEST',
          primaryColor: '#10B981',
          accentColor: '#E91E6D',
        },
      },
    }),
  };
});

describe('PrintableInvoice', () => {
  beforeEach(() => {
    vi.spyOn(window, 'print').mockImplementation(() => undefined);
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders invoice details without auto-printing', () => {
    render(
      <PrintableInvoice
        invoice={{
          invoiceId: 'INV-100',
          patientName: 'Ananya Test',
          uhid: 'UH-100',
          patientPhone: '9876543210',
          patientSex: 'F',
          patientAge: 29,
          date: '2026-04-19',
          doctorName: 'Dr. Kumar',
          department: 'General',
          visitType: 'OP',
          paymentMode: 'Cash',
          billedBy: 'UI Admin',
          lineItems: [
            { description: 'Consultation', qty: 1, rate: 500, amount: 500 },
            { description: 'CGST (2.5%)', qty: 1, rate: 12.5, amount: 12.5 },
          ],
          subtotal: 500,
          taxableAmount: 500,
          cgst: 12.5,
          sgst: 12.5,
          cgstRate: 2.5,
          sgstRate: 2.5,
          tax: 25,
          grandTotal: 525,
        }}
        autoClose={false}
      />,
    );

    expect(window.print).not.toHaveBeenCalled();
    expect(screen.getByText('Tenant Print Hospital')).toBeInTheDocument();
    expect(screen.getByText('INV-100')).toBeInTheDocument();
    expect(screen.getByText('Ananya Test')).toBeInTheDocument();
    expect(screen.getByText(/UHID:/)).toHaveTextContent('UHID: UH-100');
    expect(screen.getByText(/Phone:/)).toHaveTextContent('Phone: 9876543210');
    expect(screen.getByText(/Sex:/)).toHaveTextContent('Sex: Female');
    expect(screen.getByText(/Age:/)).toHaveTextContent('Age: 29');
    expect(screen.getByText(/Department:/)).toHaveTextContent('Department: General');
    expect(screen.getByText('Consultation')).toBeInTheDocument();
    expect(screen.getByText('Net Payable')).toBeInTheDocument();
    expect(screen.getByText('CGST%')).toBeInTheDocument();
    expect(screen.getByText('SGST%')).toBeInTheDocument();
    expect(screen.getByText('Expiry')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getAllByText('Rs 525.00').length).toBeGreaterThan(0);
  });

  it('closes the window when autoClose is enabled', () => {
    vi.useFakeTimers();

    render(
      <PrintableInvoice
        invoice={{
          invoiceId: 'INV-101',
          patientName: 'Walk-in Patient',
          uhid: 'Walk-in',
          date: '2026-04-19',
          lineItems: [{ description: 'General Service', amount: 100 }],
        }}
        autoClose
      />,
    );

    vi.advanceTimersByTime(500);

    expect(window.print).not.toHaveBeenCalled();
    expect(window.close).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });
});
