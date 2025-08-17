import fs from 'fs-extra';
import path from 'node:path';

function encodeImageAsDataUri(filePath) {
	const buf = fs.readFileSync(filePath);
	const b64 = buf.toString('base64');
	const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
	return `data:image/${ext};base64,${b64}`;
}

function safeJsonRead(p) {
	try { return fs.readJsonSync(p, { throws: false }) || null; } catch { return null; }
}

function escapeHtml(s){
	return String(s)
		.replace(/&/g,'&amp;')
		.replace(/</g,'&lt;')
		.replace(/>/g,'&gt;')
		.replace(/"/g,'&quot;')
		.replace(/'/g,'&#39;');
}

export async function writeHtmlReport({ outDir, episodes, embedImages = true }) {
	let totalSteps = 0;
	const sections = [];

	for (const { goal, episode } of episodes) {
		const rows = [];
		const timeline = [];
		const goalDesc = goal.description || '';
		for (const artifactPath of episode.artifacts) {
			const base = path.basename(artifactPath);
			const tag = base.replace(/\.png$/i, '');
			const parts = tag.split('-');
			const stepIdx = parts[0] ?? '';
			const action = parts.slice(1).join('-') || '(unknown)';

			let ts = '';
			let sidecar = null;
			try {
				const st = await fs.stat(artifactPath);
				ts = new Date(st.mtimeMs).toISOString();
				sidecar = safeJsonRead(path.join(outDir, `${tag}.json`));
			} catch {}

			const imgSrc = embedImages ? encodeImageAsDataUri(artifactPath) : path.relative(outDir, artifactPath);
			const linkHref = path.relative(outDir, artifactPath);

			rows.push(
				`<tr>` +
					`<td class="mono">${stepIdx}</td>` +
					`<td>` +
						`<div class="act">${action}</div>` +
						(sidecar && sidecar.title ? `<div class="muted">${sidecar.title}</div>` : '') +
						(sidecar && sidecar.url ? `<div class="mono url">${sidecar.url}</div>` : '') +
						(sidecar && sidecar.meta ? `<pre class="mono" style="background:#f7f7f7;border:1px solid var(--bd);border-radius:6px;padding:6px 8px;white-space:pre-wrap;">${escapeHtml(JSON.stringify(sidecar.meta, null, 2))}</pre>` : '') +
					`</td>` +
					`<td class="mono">${ts}</td>` +
					`<td class="shot">` +
						`<a href="${linkHref}" target="_blank" title="${base}">` +
							`<img src="${imgSrc}" alt="${base}"/>` +
						`</a>` +
						`<div class="filename mono">${base}</div>` +
					`</td>` +
				`</tr>`
			);
			totalSteps++;

			// timeline card
			timeline.push(
				`<div class="card">` +
					`<div class="card-h">#${stepIdx} • ${action}</div>` +
					`<div class="card-b">` +
						(sidecar && sidecar.title ? `<div class="muted">${sidecar.title}</div>` : '') +
						(sidecar && sidecar.url ? `<div class="mono small">${sidecar.url}</div>` : '') +
					`</div>` +
				`</div>`
			);
		}

		sections.push(`
			<section class="goal">
				<h2>Goal: ${goal.id}</h2>
				<div class="meta">${goalDesc}</div>
				<div class="meta">Status: ${episode.status || 'n/a'} • Steps returned: ${Array.isArray(episode.steps) ? episode.steps.length : 'n/a'} • Screenshots: ${episode.artifacts.length}</div>
				<div class="layout">
					<div class="timeline">${timeline.join('\n')}</div>
					<div class="tablewrap">
						<table class="steps">
							<thead>
								<tr><th>Step</th><th>Action • Page</th><th>Timestamp</th><th>Screenshot</th></tr>
							</thead>
							<tbody>
								${rows.join('\n')}
							</tbody>
						</table>
					</div>
				</div>
			</section>
		`);
	}

	const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<title>AI QA Report</title>
<style>
	:root { --fg:#111; --muted:#666; --bd:#ddd; --bg:#fff; --code:#f7f7f7; --accent:#3b82f6; }
	*{box-sizing:border-box}
	body{font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Arial; color:var(--fg); background:var(--bg); margin:0; padding:20px}
	h1{margin:0 0 8px 0;font-size:24px}
	.summary{color:var(--muted); margin-bottom:16px}
	.controls{display:flex; gap:8px; margin-bottom:12px}
	input[type="search"]{padding:8px 10px; border:1px solid var(--bd); border-radius:6px; min-width:260px}
	.goal{margin:22px 0 34px 0; padding-top:8px; border-top:1px solid var(--bd)}
	h2{font-size:18px; margin:0 0 4px 0}
	.meta{color:var(--muted); font-size:13px; margin-bottom:8px}
	.layout{display:grid; grid-template-columns: 260px 1fr; gap:16px}
	.timeline{position:sticky; top:12px; align-self:start; display:flex; flex-direction:column; gap:8px}
	.card{border:1px solid var(--bd); border-radius:8px; padding:8px 10px; background:#fff}
	.card-h{font-weight:600; margin-bottom:4px}
	.card-b{font-size:12px}
	.small{font-size:11px}
	.tablewrap{overflow:auto}
	table{border-collapse:collapse; width:100%}
	th,td{border:1px solid var(--bd); padding:6px 8px; font-size:13px; vertical-align:top}
	th{background:#fafafa; text-align:left; position:sticky; top:0}
	td.shot img{max-width:460px; border:1px solid var(--bd); border-radius:4px}
	.filename{color:var(--muted); font-size:12px; margin-top:4px}
	.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
	.url{font-size:12px}
</style>
<script>
function setup() {
	const q = document.querySelector('#q');
	q?.addEventListener('input', () => {
		const term = q.value.toLowerCase();
		for (const row of document.querySelectorAll('table.steps tbody tr')) {
			const text = row.textContent.toLowerCase();
			row.style.display = term && !text.includes(term) ? 'none' : '';
		}
	});
}
window.addEventListener('DOMContentLoaded', setup);
</script>
</head>
<body>
<h1>AI QA Report</h1>
<div class="summary">Total screenshots: ${totalSteps}. Generated at ${new Date().toISOString()}.</div>
<div class="controls">
	<input id="q" type="search" placeholder="Filter steps by action, URL, or filename..."/>
</div>
${sections.join('\n')}
</body>
</html>`;

	await fs.writeFile(path.join(outDir, 'report.html'), html, 'utf8');
} 