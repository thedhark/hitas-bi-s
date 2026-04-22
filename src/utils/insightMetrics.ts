export const getCompletionRate = (completed: number, total: number, emptyValue = 100) => {
    if (total <= 0) return emptyValue;
    return Math.max(0, Math.min(100, Math.round((completed / total) * 100)));
};

export const getProgressWidth = (percent: number, minWidth = 8) =>
    Math.min(100, Math.max(minWidth, Number.isFinite(percent) ? percent : 0));
