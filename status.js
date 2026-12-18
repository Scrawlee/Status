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
const date = (t) => new Date(t * 1000).toLocaleString('en-GB', { timeZone: 'UTC' }) + ' UTC';
function show(data) {
	const worst = Math.max(...Object.values(data.components));
	el('summary').textContent =
		worst === 2
			? 'Some services are down'
			: worst === 1
				? 'Some services are degraded'
				: services.every((s) => data.components[s] === 0)
					? 'All services operational'
					: 'Some checks are unavailable';
	el('stamp').textContent = 'Last checked ' + date(data.at);
	const panel = el('services');
	panel.hidden = false;
	panel.replaceChildren();
	const today = Math.floor(data.at / 86400);
	for (const name of services) {
		const n = data.components[name];
		const section = add(panel, 'div'),
			line = add(section, 'div', '', 'line');
		add(line, 'b', name);
		add(line, 'span', labels[n] ?? 'No data', 's' + n);
		const bars = add(section, 'div', '', 'bars');
		for (let day = today - 89; day <= today; day++) {
			const v = data.days[day]?.[name];
			add(bars, 'i', '', 's' + v).title = new Date(day * 86400000).toISOString().slice(0, 10) + ' · ' + (labels[v] ?? 'No data');
		}
	}
	const history = el('history');
	history.replaceChildren();
	if (!data.incidents.length) add(history, 'p', 'No incidents reported.');
	for (const item of data.incidents) {
		const row = add(history, 'article');
		add(row, 'small', date(item.at) + ' · ' + item.state);
		add(row, 'p', item.title).style.fontWeight = '700';
		add(row, 'p', item.message);
	}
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
