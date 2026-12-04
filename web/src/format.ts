export function ccd(micro: string | bigint, digits = 2): string {
    const m = BigInt(micro);
    const whole = m / 1_000_000n;
    const frac = (m % 1_000_000n).toString().padStart(6, '0').slice(0, digits);
    return `${whole.toLocaleString('en-US')}${digits > 0 ? '.' + frac : ''} CCD`;
}

export function toMicro(ccdText: string): bigint {
    const t = ccdText.trim();
    if (!/^\d+(\.\d{1,6})?$/.test(t)) throw new Error('Enter an amount like 25 or 0.5');
    const [w, f = ''] = t.split('.');
    return BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, '0'));
}

/** "0d 6h 0m 0s 0ms" → "6 hours"; "90d 0h …" → "90 days". */
export function duration(d: string): string {
    const m = /(\d+)d (\d+)h (\d+)m/.exec(d);
    if (!m) return d;
    const [days, hours, mins] = m.slice(1).map(Number);
    const parts = [];
    if (days) parts.push(`${days} day${days === 1 ? '' : 's'}`);
    if (hours) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
    if (mins) parts.push(`${mins} min`);
    return parts.join(' ') || '0';
}

export function when(iso: string): string {
    const t = new Date(iso);
    const diff = t.getTime() - Date.now();
    const abs = Math.abs(diff);
    const h = Math.floor(abs / 3_600_000);
    const m = Math.floor((abs % 3_600_000) / 60_000);
    const rel = h > 0 ? `${h}h ${m}m` : `${m}m`;
    const stamp = t.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return diff >= 0 ? `${stamp} (in ${rel})` : `${stamp} (${rel} ago)`;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
