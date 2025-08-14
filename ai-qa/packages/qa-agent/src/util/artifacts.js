import fs from 'fs-extra';

export async function ensureArtifactsDir(dir) {
	await fs.mkdirp(dir);
	return dir;
} 