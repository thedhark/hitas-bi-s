import type { Drug } from '../context/dataStore';
import inventoryStatusConfig from '../config/inventoryStatus.json';

export type InventoryExpiryState = 'unknown' | 'expired' | 'expiring-30' | 'expiring-90' | 'good';
export type InventoryPrimaryState = 'expired' | 'out-of-stock' | 'low-stock' | 'healthy';

const DAY_MS = 1000 * 60 * 60 * 24;
const SOON_DAYS = inventoryStatusConfig.expiryWindows.soonDays;
const WARNING_DAYS = inventoryStatusConfig.expiryWindows.warningDays;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export function getDrugExpiryMeta(expiry?: string) {
    if (!expiry) {
        return {
            state: 'unknown' as InventoryExpiryState,
            label: 'N/A',
            daysUntilExpiry: null,
        };
    }

    const parsed = new Date(expiry);
    if (!Number.isFinite(parsed.getTime())) {
        return {
            state: 'unknown' as InventoryExpiryState,
            label: 'N/A',
            daysUntilExpiry: null,
        };
    }

    const diffDays = Math.ceil((startOfDay(parsed).getTime() - startOfDay(new Date()).getTime()) / DAY_MS);

    if (diffDays < 0) {
        return { state: 'expired' as InventoryExpiryState, label: 'Expired', daysUntilExpiry: diffDays };
    }
    if (diffDays <= SOON_DAYS) {
        return { state: 'expiring-30' as InventoryExpiryState, label: '< 30 Days', daysUntilExpiry: diffDays };
    }
    if (diffDays <= WARNING_DAYS) {
        return { state: 'expiring-90' as InventoryExpiryState, label: '< 90 Days', daysUntilExpiry: diffDays };
    }

    return { state: 'good' as InventoryExpiryState, label: 'Good', daysUntilExpiry: diffDays };
}

export function getDrugInventoryMeta(drug: Pick<Drug, 'stock' | 'reorderLevel' | 'expiry'>) {
    const expiry = getDrugExpiryMeta(drug.expiry);
    const stock = Number(drug.stock || 0);
    const reorderLevel = Number(drug.reorderLevel || 0);
    const outOfStock = stock <= 0;
    const lowStock = !outOfStock && stock <= reorderLevel;
    const expired = expiry.state === 'expired';
    const expiringIn30Days = expiry.state === 'expiring-30';
    const expiringIn90Days = expiry.state === 'expiring-90';
    const expiringSoon = expiry.state === 'expiring-30' || expiry.state === 'expiring-90';
    const healthy = !outOfStock && !lowStock && !expired && !expiringSoon;

    let primaryStatus: InventoryPrimaryState = 'healthy';
    if (expired) primaryStatus = 'expired';
    else if (outOfStock) primaryStatus = 'out-of-stock';
    else if (lowStock) primaryStatus = 'low-stock';

    return {
        expiry,
        stock,
        reorderLevel,
        outOfStock,
        lowStock,
        expired,
        expiringIn30Days,
        expiringIn90Days,
        expiringSoon,
        healthy,
        primaryStatus,
    };
}
