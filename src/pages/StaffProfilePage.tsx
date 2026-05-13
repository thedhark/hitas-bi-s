import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDataStore } from '../context/dataStore';
import StaffProfileWorkspace, { currentStatusStyle } from '../components/hr/StaffProfileWorkspace';
import { doctorNameMatches } from '../utils/appointments';

export { currentStatusStyle };

export default function StaffProfilePage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { state } = useDataStore();

    const targetId = useMemo(() => {
        const candidate = id || state.currentUser?.staffId || state.currentUser?.id;
        if (!candidate) return '';
        if (candidate.startsWith('ADM-')) {
            const num = candidate.split('-')[1];
            return `ST-${num.padStart(3, '0')}`;
        }
        return candidate;
    }, [id, state.currentUser?.id]);

    const staff = state.staff.find(member =>
        member.id === targetId ||
        member.id === state.currentUser?.staffId ||
        member.id === state.currentUser?.id ||
        doctorNameMatches(member.name, state.currentUser?.name || '')
    );

    if (!staff) {
        return (
            <div className="rounded-xl border border-border-light bg-white p-8 text-center">
                <h2 className="text-xl font-black text-text-main">Staff Member Not Found</h2>
                <p className="text-text-muted mt-2">The profile does not exist or has been removed.</p>
                <button
                    onClick={() => navigate('/hr#directory')}
                    className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
                >
                    Back to Directory
                </button>
            </div>
        );
    }

    return <StaffProfileWorkspace staff={staff} />;
}
