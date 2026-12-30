/** Only echo tokens shaped like command or option names. */
export function safeCliToken(token: string): string | undefined {
	return /^-{0,2}[A-Za-z][A-Za-z-]{0,31}$/u.test(token) ? token : undefined;
}

/** Suggest a unique nearby spelling, never a value or a different kind of token. */
export function suggestCliToken(token: string, candidates: Iterable<string>): string | undefined {
	if (!safeCliToken(token)) return undefined;
	const prefix = flagPrefix(token);
	const input = token.slice(prefix.length).toLowerCase();
	let best: string | undefined;
	let bestDistance = Infinity;
	for (const candidate of new Set(candidates)) {
		if (candidate === token || !safeCliToken(candidate) || flagPrefix(candidate) !== prefix) continue;
		const name = candidate.slice(prefix.length).toLowerCase();
		const length = Math.max(input.length, name.length);
		// One edit for ordinary names, two for longer names. One-letter flags are indistinguishable typos.
		const limit = length < 3 ? 0 : length < 6 ? 1 : 2;
		if (!limit || Math.abs(input.length - name.length) > limit) continue;
		const distance = editDistance(input, name);
		if (distance > limit || distance > bestDistance) continue;
		best = distance === bestDistance ? undefined : candidate;
		bestDistance = distance;
	}
	return best;
}

function flagPrefix(token: string): string {
	return token.startsWith('--') ? '--' : token.startsWith('-') ? '-' : '';
}

/** Edit distance with one edit for an adjacent swap. Both inputs are bounded by safeCliToken. */
function editDistance(a: string, b: string): number {
	const rows = Array.from({ length: a.length + 1 }, (_, index) => [index]);
	rows[0] = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let distance = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				distance = Math.min(distance, rows[i - 2][j - 2] + 1);
			rows[i][j] = distance;
		}
	}
	return rows[a.length][b.length];
}
