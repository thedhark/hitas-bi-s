import type { LabOrder } from '../context/dataStore';

const asTrimmed = (value?: string | null) => String(value || '').trim();

export const getLabOrderStatus = (order?: Partial<LabOrder> | null) => asTrimmed(order?.status).toLowerCase();

export const isLabOrderAccepted = (order?: Partial<LabOrder> | null) => Boolean(asTrimmed(order?.acceptedAt));

export const isLabOrderVerified = (order?: Partial<LabOrder> | null) => Boolean(asTrimmed(order?.resultVerifiedAt));

export const isLabOrderPublished = (order?: Partial<LabOrder> | null) => {
    const status = getLabOrderStatus(order);
    return status === 'delivered' || isLabOrderVerified(order);
};

export const isLabOrderQueueItem = (order?: Partial<LabOrder> | null) => {
    const status = getLabOrderStatus(order);
    return status === 'ordered' && !isLabOrderAccepted(order) && !isLabOrderPublished(order);
};

export const isLabOrderTodayItem = (order?: Partial<LabOrder> | null) => {
    if (!order || isLabOrderPublished(order)) return false;
    const status = getLabOrderStatus(order);
    if (isLabOrderAccepted(order) || status === 'sample-collected' || status === 'processing' || status === 'completed') {
        return true;
    }
    if (status !== 'ordered') return false;
    const orderDate = String(order.date || '').trim();
    if (!orderDate) return false;
    const today = new Date().toISOString().slice(0, 10);
    return orderDate === today;
};

export const isLabOrderHistoryItem = (order?: Partial<LabOrder> | null) => isLabOrderPublished(order);

export const isLabOrderPending = (order?: Partial<LabOrder> | null) => !isLabOrderHistoryItem(order);

export const isLabOrderSampleReceived = (order?: Partial<LabOrder> | null) => {
    if (!order) return false;
    const status = getLabOrderStatus(order);
    return isLabOrderAccepted(order) || status === 'sample-collected' || status === 'processing' || status === 'completed' || status === 'delivered';
};

export const isLabOrderReadyToDispatch = (order?: Partial<LabOrder> | null) => getLabOrderStatus(order) === 'completed' && isLabOrderVerified(order);

export const isLabOrderBeingProcessed = (order?: Partial<LabOrder> | null) => {
    const status = getLabOrderStatus(order);
    return status === 'sample-collected' || status === 'processing';
};

export const getLabOrderLifecycleLabel = (order?: Partial<LabOrder> | null) => {
    if (isLabOrderHistoryItem(order)) return 'Published Result';
    if (isLabOrderQueueItem(order)) return 'Scheduled Tests';
    if (isLabOrderTodayItem(order)) return "Today's Tests";
    return 'Pending';
};
