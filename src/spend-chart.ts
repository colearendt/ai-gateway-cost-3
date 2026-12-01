import type { summarize } from './core/dashboard';

type Trends = ReturnType<typeof summarize>['trends'];
export function renderSpendChart(trends: Trends, money: (n: number | null) => string) {
  const select = document.getElementById('chart-period')! as unknown as HTMLSelectElement;
  const chart = document.getElementById('spend-chart')!;
  const detail = document.getElementById('chart-point')!;
  const data = document.getElementById('trends')!;
  const render = () => {
    const period = select.value as keyof Trends;
    const rows = trends[period];
    const peak = Math.max(0, ...rows.map(row => row.cost ?? 0));
    const ceiling = peak ? Number(peak.toPrecision(1)) : 0;
    const max = ceiling < peak ? ceiling + 10 ** Math.floor(Math.log10(peak)) : ceiling;
    const describe = (row: Trends['day'][number]) => {
      const amount = row.cost === null ? row.covered ? 'No prices reported' : 'No coverage' : `${money(row.cost)}${row.partial ? ' reported (partial)' : ''}`;
      return `${row.date} · ${amount} · ${row.covered}/${row.days} days covered${row.unpriced ? ` · ${row.unpriced.toLocaleString()} requests without prices` : ''}`;
    };
    chart.replaceChildren();
    const list = document.createElement('ol');
    for (const row of rows) {
      const li = document.createElement('li');
      li.textContent = describe(row);
      list.appendChild(li);
    }
    data.replaceChildren(list);
    const priced = rows.filter(row => row.cost !== null);
    if (!priced.length) {
      detail.textContent = rows.some(row => row.covered) ? 'No priced spend for this period yet.' : 'No spend data yet. Select “Import recent logs” to get started.';
      return;
    }
    const plot = document.createElement('div');
    plot.className = 'plot';
    const axis = document.createElement('div');
    axis.className = 'chart-axis';
    axis.setAttribute('aria-hidden', 'true');
    for (const value of max ? [max, max / 2, 0] : [0]) {
      const tick = document.createElement('span');
      tick.textContent = value > 0 && value < .01 ? `$${Number(value.toPrecision(2))}` : money(value);
      axis.appendChild(tick);
    }
    const bars = document.createElement('div');
    bars.className = 'chart-bars';
    const defaultText = `${period === 'day' ? 'Latest priced day' : 'Latest priced window ending'}: ${describe(priced.at(-1)!)}`;
    detail.textContent = defaultText;
    for (const row of rows) {
      const bar = document.createElement('button');
      bar.type = 'button';
      bar.className = `chart-slot ${row.cost === null ? 'missing' : row.partial ? 'partial' : 'measured'}`;
      bar.setAttribute('aria-label', describe(row));
      bar.title = describe(row);
      const mark = document.createElement('span');
      if (row.cost === 0) mark.className = 'zero';
      if (row.cost !== null && max > 0) mark.style.height = `${100 * row.cost / max}%`;
      if (row.cost === null) mark.hidden = true;
      bar.appendChild(mark);
      bar.onpointerenter = bar.onfocus = bar.onclick = () => { detail.textContent = describe(row); };
      bars.appendChild(bar);
    }
    const dates = document.createElement('div');
    dates.className = 'chart-dates';
    for (const date of [rows[0].date, rows.at(-1)!.date]) {
      const label = document.createElement('span'); label.textContent = date; dates.appendChild(label);
    }
    for (const item of [axis, bars, dates]) plot.appendChild(item);
    chart.appendChild(plot);
  };
  select.disabled = false;
  select.onchange = render;
  render();
}
