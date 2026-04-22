/**
 * Utility functions for pharmacy dosage parsing and logic.
 */

export function calculateDispenseQty(frequency: string, duration: string): number {
    const freqLower = (frequency || '').toLowerCase().trim();
    const durLower = (duration || '').toLowerCase().trim();

    let timesPerDay = 1; // Default fallback amount

    // Parse Standard Dosing Strings 
    if (freqLower.includes('-')) {
        // e.g. "1-1-1" or "1-0-1"
        const parts = freqLower.split('-');
        let sum = 0;
        for (const p of parts) {
            const val = parseFloat(p);
            if (!isNaN(val)) sum += val;
        }
        timesPerDay = sum > 0 ? sum : 1;
    } else if (freqLower === 'od' || freqLower === 'once') {
        timesPerDay = 1;
    } else if (freqLower === 'bid' || freqLower === 'bd' || freqLower === 'twice') {
        timesPerDay = 2;
    } else if (freqLower === 'tid' || freqLower === 'tds' || freqLower === 'thrice') {
        timesPerDay = 3;
    } else if (freqLower === 'qid') {
        timesPerDay = 4;
    } else if (freqLower === 'prn' || freqLower === 'sos') {
        timesPerDay = 1; // "As needed", we assume 1/day minimum to be safe
    } else {
        // Fallback: try finding a raw number
        const match = freqLower.match(/\d+(\.\d+)?/);
        if (match) {
            timesPerDay = parseFloat(match[0]);
        }
    }

    let totalDays = 1; // Default fallback days

    // Parse Duration Strings
    if (durLower.includes('week') || durLower.includes('wks')) {
        const match = durLower.match(/\d+(\.\d+)?/);
        totalDays = match ? parseFloat(match[0]) * 7 : 7;
    } else if (durLower.includes('month') || durLower.includes('mos')) {
        const match = durLower.match(/\d+(\.\d+)?/);
        totalDays = match ? parseFloat(match[0]) * 30 : 30;
    } else if (durLower.includes('day')) {
        const match = durLower.match(/\d+(\.\d+)?/);
        totalDays = match ? parseFloat(match[0]) : 1;
    } else {
        // Fallback: raw number
        const match = durLower.match(/\d+(\.\d+)?/);
        if (match) {
            totalDays = parseFloat(match[0]);
        }
    }

    const calculatedQty = Math.ceil(timesPerDay * totalDays);
    return calculatedQty > 0 ? calculatedQty : 1; // Never return 0 qty
}
