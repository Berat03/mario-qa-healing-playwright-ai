import fs from 'fs-extra';
import path from 'node:path';

function encodeImageAsDataUri(filePath) {
	const buf = fs.readFileSync(filePath);
	const b64 = buf.toString('base64');
	const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
	return `data:image/${ext};base64,${b64}`;
}

export async function writeHtmlReport({ outDir, episodes, embedImages = true }) {
	let totalSteps = 0;
	const sections = [];

	for (const { goal, episode } of episodes) {
		const rows = [];
		for (const artifactPath of episode.artifacts) {
			const base = path.basename(artifactPath);
			const tag = base.replace(/\.png$/i, '');
			const parts = tag.split('-');
			const stepIdx = parts[0] ?? '';
			const action = parts.slice(1).join('-') || '(unknown)';

			let ts = '';
			try {
				const st = await fs.stat(artifactPath);
				ts = new Date(st.mtimeMs).toISOString();
			} catch {}

			const imgSrc = embedImages ? encodeImageAsDataUri(artifactPath) : path.relative(outDir, artifactPath);
			const linkHref = path.relative(outDir, artifactPath);

			rows.push(
				`<tr>` +
					`<td class="mono">${stepIdx}</td>` +
					`<td>${action}</td>` +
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
		}

		sections.push(`
			<section class="goal">
				<h2>Goal: ${goal.id}</h2>
				<div class="meta">Status: ${episode.status || 'n/a'} • Steps returned: ${Array.isArray(episode.steps) ? episode.steps.length : 'n/a'} • Screenshots: ${episode.artifacts.length}</div>
				<table class="steps">
					<thead>
						<tr><th>Step</th><th>Action</th><th>Timestamp</th><th>Screenshot</th></tr>
					</thead>
					<tbody>
						${rows.join('\n')}
					</tbody>
				</table>
			</section>
		`);
	}

	const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<title>AI QA Report</title>
<style>
	:root { --fg:#111; --muted:#666; --bd:#ddd; --bg:#fff; --code:#f7f7f7; }
	*{box-sizing:border-box}
	body{font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Arial; color:var(--fg); background:var(--bg); margin:0; padding:20px}
	h1{margin:0 0 8px 0;font-size:24px}
	.summary{color:var(--muted); margin-bottom:16px}
	.goal{margin:22px 0 34px 0; padding-top:8px; border-top:1px solid var(--bd)}
	h2{font-size:18px; margin:0 0 4px 0}
	.meta{color:var(--muted); font-size:13px; margin-bottom:8px}
	table{border-collapse:collapse; width:100%}
	th,td{border:1px solid var(--bd); padding:6px 8px; font-size:13px; vertical-align:top}
	th{background:#fafafa; text-align:left; position:sticky; top:0}
	td.shot img{max-width:460px; border:1px solid var(--bd); border-radius:4px}
	.filename{color:var(--muted); font-size:12px; margin-top:4px}
	.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
</style>
</head>
<body>
<h1>AI QA Report</h1>
<div class="summary">Total screenshots: ${totalSteps}. Generated at ${new Date().toISOString()}.</div>
${sections.join('\n')}
</body>
</html>`;

	await fs.writeFile(path.join(outDir, 'report.html'), html, 'utf8');
} 