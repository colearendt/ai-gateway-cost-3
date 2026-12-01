import type { importStatus } from './import-status';

type Status = Awaited<ReturnType<typeof importStatus>>;
export function watchImports(load: () => Promise<Status>, manualInFlight: () => boolean) {
  const panel = document.querySelector<HTMLDetailsElement>('#import-debug')!;
  const headline = document.getElementById('import-state')!;
  const list = document.getElementById('import-days')!;
  const labels = { queued: 'Waiting', running: 'Importing', failed: 'Failed', partial: 'Today so far', complete: 'Complete day', uncovered: 'No coverage confirmed', unchanged: 'Existing snapshot kept' };
  let pending: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    if (!panel.open || document.hidden || pending) return pending;
    clearTimeout(timer);
    let interval = manualInFlight() ? 2000 : 15000;
    pending = (async () => {
      try {
        const {missing, run} = await load();
        const stale = run?.status === 'running' && Date.now() - Date.parse(run.updatedAt) > 120000;
        if (run?.status === 'running' && !stale) interval = 2000;
        const errors = run?.days.filter(day => day.status === 'failed').length ?? 0;
        const outcome = stale ? 'No recent progress; the import may have stopped.' : run?.status === 'running' ? 'In progress' : run?.status === 'failed' ? 'Stopped; check Worker logs' : errors ? `Finished with ${errors} failed ${errors === 1 ? 'day' : 'days'}` : 'Finished';
        const summary = missing.length ? `Set these Worker bindings before importing: ${missing.join(', ')}.` : !run ? 'No imports yet. Select “Import recent logs” to start.' : `${run.source === 'manual' ? 'Manual' : 'Scheduled'} import · ${outcome} · last updated ${run.updatedAt.slice(0, 19).replace('T', ' ')} UTC`;
        if (headline.textContent !== summary) headline.textContent = summary;
        list.replaceChildren(...(run?.days ?? []).map(day => {
          const row = document.createElement('li');
          row.textContent = `${day.date} · ${labels[day.status]}${'message' in day ? ` · ${day.message}` : 'requests' in day && (day.status === 'partial' || day.status === 'complete') ? ` · ${day.requests.toLocaleString()} requests · ${day.unpriced.toLocaleString()} unpriced` : ''}`;
          return row;
        }));
      } catch {
        headline.textContent = 'Cannot read live status. Check your Access session or the Worker and D1 setup.';
      } finally {
        pending = undefined;
        if (panel.open && !document.hidden) timer = setTimeout(check, interval);
      }
    })();
    return pending;
  };
  const update = () => { if (panel.open && !document.hidden) void check(); else clearTimeout(timer); };
  panel.addEventListener('toggle', update);
  document.addEventListener('visibilitychange', update);
  return check;
}
