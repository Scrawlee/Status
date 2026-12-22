const labels = ['Operational', 'Degraded', 'Outage'];
const services = [
	'Site',
	'API',
	'Sign-in',
	'Scrawl hosting',
	'Images',
	'Builds',
	'Uploads',
	'Cloud data',
	'Rooms',
	'MCP',
	'Short links',
	'Studio',
	'Mail delivery'
];
/** Each status node serves the data and a copy of this page. */
const node = (n) => 'https://status' + n + '.scrawlee.com' + (n === 4 ? '' : ':8443') + '/';
const el = (id) => document.getElementById(id);
function add(parent, tag, text = '', cls = '') {
	const e = document.createElement(tag);
	e.className = cls;
	e.textContent = text;
	parent.append(e);
	return e;
}
/** Text whose web addresses open in a new tab, shown without `https://`. */
function addText(parent, tag, text) {
	const e = add(parent, tag);
	for (const [i, part] of text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).entries()) {
		if (i % 2) {
			const a = add(e, 'a', part.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''));
			a.href = part;
			a.target = '_blank';
			a.rel = 'noopener noreferrer';
		} else e.append(part);
	}
	return e;
}
const date = (t) => new Date(t * 1000).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';
const day = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });
const hour = (t) => new Date(t * 1000).toLocaleTimeString('en-GB', { timeZone: 'UTC', timeStyle: 'short' });
const states = { investigating: 'Investigating', monitoring: 'Monitoring', maintenance: 'Maintenance', resolved: 'Resolved' };

/** The bars cover the history there is: up to 90 days, or finer buckets while it is short. */
function range(data) {
	const now = data.at;
	if (data.bucket) {
		const size = data.bucket;
		const first = Math.floor(data.first / size);
		const last = Math.floor(now / size);
		const out = [];
		for (let b = first; b <= last; b++) out.push({ from: b * size, to: (b + 1) * size, checks: data.buckets[b] });
		return out;
	}
	const today = Math.floor(now / 86400);
	const first = Math.max(today - 89, data.first_day ?? today - 89);
	const out = [];
	for (let d = first; d <= today; d++) out.push({ from: d * 86400, to: (d + 1) * 86400, checks: data.days[d] });
	return out;
}
function span(slots) {
	const secs = slots.at(-1).to - slots[0].from;
	if (secs >= 2 * 86400) return 'Last ' + Math.round(secs / 86400) + ' days';
	if (secs >= 2 * 3600) return 'Last ' + Math.round(secs / 3600) + ' hours';
	return 'Last ' + Math.max(1, Math.round(secs / 60)) + ' minutes';
}
const label = (slot, daily) => (daily ? day(slot.from) : day(slot.from) + ', ' + hour(slot.from) + ' to ' + hour(slot.to));

// One tooltip for every bar, placed above the bar under the pointer or focus.
const tip = document.createElement('div');
tip.className = 'tip';
tip.hidden = true;
tip.setAttribute('role', 'tooltip');
document.body.append(tip);
function showTip(bar) {
	const info = bar._info;
	if (!info) return;
	tip.replaceChildren();
	add(tip, 'b', info.when);
	// A posted entry names what happened; the bare status only without one.
	for (const text of info.incidents.length ? info.incidents : [info.status]) add(add(tip, 'div', '', 'row'), 'span', text, 't' + info.level);
	tip.hidden = false;
	const r = bar.getBoundingClientRect();
	const w = tip.offsetWidth;
	const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 8);
	tip.style.left = x + window.scrollX + 'px';
	tip.style.top = r.top + window.scrollY - tip.offsetHeight - 8 + 'px';
}
const hideTip = () => (tip.hidden = true);
for (const [type, fn] of [
	['pointerover', (e) => e.target.closest?.('.bars i') && showTip(e.target.closest('.bars i'))],
	['focusin', (e) => e.target.closest?.('.bars i') && showTip(e.target.closest('.bars i'))],
	['pointerout', hideTip],
	['focusout', hideTip]
])
	document.addEventListener(type, fn);
window.addEventListener('scroll', hideTip, { passive: true });

const planned = (i) => (i.kind ?? (i.state === 'maintenance' ? 'maintenance' : 'incident')) === 'maintenance';
/** A service's state from what was measured and what the team declared: 0 to 2, or 'm' for planned work. */
function severity(measured, covering, name) {
	// Planned work wins over what the probes saw: it was expected.
	if (covering.some(planned)) return 'm';
	// An impact the team set for this very service wins over the probes too.
	const set = covering.map((i) => i.impacts?.[name]).filter(Boolean);
	if (set.length) return Math.max(...set);
	let v = measured;
	for (const i of covering) if (i.impact) v = Math.max(v ?? 0, i.impact);
	return v;
}
const word = (v) => (v === 'm' ? 'Maintenance' : (labels[v] ?? 'No data'));

function show(data) {
	const incidents = data.incidents ?? [];
	// Now: what is measured, and the entries still going on.
	const now = Math.max(data.at, Date.now() / 1000);
	const going = incidents.filter((i) => i.at <= now && (i.ended ?? Infinity) > now && (planned(i) || i.state !== 'resolved'));
	const current = Object.fromEntries(
		services.map((s) => [
			s,
			severity(
				data.components[s],
				going.filter((i) => i.components?.includes(s)),
				s
			)
		])
	);
	const all = Object.values(current);
	const worst = Math.max(...all.filter((v) => typeof v === 'number'));
	el('summary').textContent =
		worst === 2
			? 'Some services are down'
			: worst === 1
				? 'Some services are degraded'
				: all.includes('m')
					? 'Maintenance in progress'
					: all.every((v) => v === 0)
						? 'All services operational'
						: 'Some checks are unavailable';
	el('stamp').textContent = 'Last checked ' + date(data.at);
	const slots = range(data);
	const daily = !data.bucket;
	el('span').textContent = span(slots);
	const long = slots.at(-1).to - slots[0].from >= 86400;
	el('from').textContent = daily ? day(slots[0].from) : (long ? day(slots[0].from) + ', ' : '') + hour(slots[0].from) + ' UTC';
	el('to').textContent = daily ? 'Today (UTC)' : 'Now';
	const panel = el('services');
	panel.hidden = false;
	panel.replaceChildren();
	for (const name of services) {
		const n = current[name];
		const section = add(panel, 'div'),
			line = add(section, 'div', '', 'line');
		add(line, 'b', name);
		add(line, 'span', word(n), 's' + n);
		const bars = add(section, 'div', '', 'bars');
		bars.setAttribute('role', 'list');
		bars.setAttribute('aria-label', name + ', ' + span(slots).toLowerCase());
		for (const slot of slots) {
			// What was measured, and what the team declared for that time.
			const covering = incidents.filter(
				(i) => i.components?.includes(name) && i.at < slot.to && (i.ended ?? data.at) >= slot.from
			);
			const v = severity(slot.checks?.[name], covering, name);
			const bar = add(bars, 'i', '', 's' + v);
			bar.tabIndex = 0;
			bar.setAttribute('role', 'listitem');
			bar._info = {
				when: label(slot, daily),
				status: word(v),
				level: v ?? 'x',
				incidents: covering.map((i) => i.title)
			};
			bar.setAttribute('aria-label', bar._info.when + ': ' + bar._info.status);
		}
	}
	const history = el('history');
	history.replaceChildren();
	if (!incidents.length) add(history, 'p', 'No incidents reported.');
	const total = Object.keys(data.components).length;
	for (const item of incidents) {
		const row = add(history, 'article');
		const kind = item.kind ?? (item.state === 'maintenance' ? 'maintenance' : 'incident');
		const head = add(row, 'div');
		head.className = 'ih';
		const pill = add(head, 'span', kind === 'notice' ? 'Notice' : kind === 'maintenance' ? 'Maintenance' : (states[item.state] ?? item.state));
		pill.className = 'pill ' + (kind === 'notice' ? 'nt' : kind === 'maintenance' ? 'mt' : item.state === 'resolved' ? 'ok' : 'ic');
		add(head, 'b', item.title);
		add(head, 'small', when(item.at, item.ended));
		if (item.message) addText(row, 'p', item.message);
		for (const u of [...(item.updates ?? [])].reverse()) {
			const step = add(row, 'p');
			step.className = 'step';
			add(step, 'small', (states[u.state] ?? u.state) + ' · ' + hour(u.at) + ' UTC');
			if (u.message) addText(step, 'span', ' ' + u.message);
		}
		const c = item.components ?? [];
		if (c.length) add(row, 'small', c.length >= total ? 'All services' : c.join(' · ')).className = 'svc';
	}
}
/** "19 Dec 2026, 12:39–12:41 UTC · 2 min", the end only when it differs. */
function when(at, ended) {
	if (!ended || ended - at < 60) return date(at);
	const mins = Math.round((ended - at) / 60);
	const long = mins < 60 ? mins + ' min' : mins < 1440 ? Math.round(mins / 6) / 10 + ' h' : Math.round(mins / 144) / 10 + ' days';
	const same = day(at) === day(ended);
	return (same ? day(at) + ', ' + hour(at) + '–' + hour(ended) + ' UTC' : date(at) + ' – ' + date(ended)) + ' · ' + long;
}
async function refresh() {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 8000);
	try {
		const data = await Promise.any(
			[1, 2, 3, 4].map(async (n) => {
				await new Promise((resolve) => setTimeout(resolve, (n - 1) * 300));
				const r = await fetch(node(n) + 'data', { signal: controller.signal });
				if (!r.ok) throw Error();
				const v = await r.json();
				if (!v.at || Math.abs(Date.now() / 1000 - v.at) > 180 || !v.days || !Array.isArray(v.incidents) || !Object.keys(v.components).length)
					throw Error();
				return v;
			})
		);
		show(data);
	} catch {
		el('summary').textContent = 'Current status unavailable';
		el('stamp').textContent = 'Trying again in 30 seconds.';
		el('services').hidden = true;
	} finally {
		controller.abort();
		clearTimeout(timeout);
		setTimeout(refresh, 30000);
	}
}
refresh();
