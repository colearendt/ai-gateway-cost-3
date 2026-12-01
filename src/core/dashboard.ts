import { addDays } from './aggregate';
import { projectMonth, METHOD_NOTES } from './projection';
import type { ProjectionMethod } from './types';

export interface Day { date: string; cost: number; requests: number; unpriced: number }

function window(rows: Day[], days: number) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const unpriced = rows.reduce((sum, row) => sum + row.unpriced, 0);
  const cost = rows.length && (!requests || unpriced < requests) ? rows.reduce((sum, row) => sum + row.cost, 0) : null;
  return { cost, requests, unpriced, days, covered: rows.length };
}

export function summarize(rows: Day[], today: string, through: string | null, methods: readonly ProjectionMethod[]) {
  const byDate = new Map(rows.map(row => [row.date, row]));
  const get = (days: number, end = today) => Array.from({ length: days }, (_, i) => byDate.get(addDays(end, i - days))).filter((r): r is Day => !!r);
  const dayOfMonth = Number(today.slice(8));
  const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const monthRows = get(dayOfMonth - 1);
  const month = window([...monthRows, ...rows.filter(r => r.date === today)], dayOfMonth);
  const completeMonth = window(monthRows, dayOfMonth - 1);
  const history: Day[] = [];
  for (let i = 1; i <= 30; i++) {
    const row = byDate.get(addDays(today, -i));
    if (!row || row.unpriced) break;
    history.unshift(row);
  }
  const forecasts = methods.map(method => {
    const sampleDays = method === 'runRate' ? Math.min(history.length, dayOfMonth - 1) : Math.min(history.length, method === 'average7' ? 7 : 30);
    const reason = through && through.slice(0, 10) < addDays(today, -1) ? 'Sync is stale.' :
      completeMonth.unpriced ? 'Some completed requests have no price.' :
      method === 'runRate' && sampleDays !== monthRows.length ? 'Month-to-date data has gaps.' :
      sampleDays < (method === 'linear' ? 7 : 1) ? (method === 'linear' ? 'Needs 7 consecutive priced or idle days.' : 'Needs a completed priced or idle day.') : null;
    if (reason) return { method, sampleDays, reason, note: METHOD_NOTES[method], confidence: null, projectedMonthTotal: null };
    const estimate = projectMonth({ history: history.slice(-sampleDays).map(r => r.cost), monthToDate: completeMonth.cost ?? 0, completedDays: sampleDays, dayOfMonth, daysInMonth }, [method])[0];
    const missing = completeMonth.days - completeMonth.covered;
    const todayEstimate = projectMonth({ history: history.slice(-sampleDays).map(r => r.cost), monthToDate: 0, completedDays: sampleDays, dayOfMonth, daysInMonth: dayOfMonth }, method === 'runRate' ? ['average7'] : [method])[0].dailyRate;
    const remaining = estimate.projectedMonthTotal + missing * estimate.dailyRate;
    return { ...estimate, projectedMonthTotal: remaining + Math.max(0, (byDate.get(today)?.cost ?? 0) - (method === 'runRate' ? estimate.dailyRate : todayEstimate)), sampleDays, reason: [missing ? `${missing} earlier days in this month were estimated, not measured.` : '', byDate.get(today)?.unpriced ? 'Some of today’s requests have no reported price.' : ''].filter(Boolean).join(' ') || null };
  });
  const point = (date: string, values: ReturnType<typeof window>, inProgress = false) => ({ date, ...values,
    partial: values.covered > 0 && (inProgress || values.unpriced > 0 || values.covered < values.days),
  });
  const daily = Array.from({length: 30}, (_, i) => {
    const date = addDays(today, i - 29);
    const row = byDate.get(date);
    return point(date, window(row ? [row] : [], 1), date === today);
  });
  const rolling = (days: number) => Array.from({length: 30}, (_, i) => {
    const date = addDays(today, i - 30);
    return point(date, window(get(days, addDays(date, 1)), days));
  });
  return { through, today: window(rows.filter(r => r.date === today), 1), month,
    week: window(get(7), 7), rollingMonth: window(get(30), 30), forecasts,
    trends: { day: daily, week: rolling(7), month: rolling(30) } };
}
