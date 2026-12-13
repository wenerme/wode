import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MaxWordDocumentBytes, WordDocumentError } from './types';

const maxBytes = MaxWordDocumentBytes;
const missingConverter = 'Legacy .doc requires LibreOffice (soffice on PATH)';

function item(path: string, name: string, value: boolean | number) {
	return `<item oor:path="/org.openoffice.Office.${path}"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`;
}

// Application settings only. A hostile document requires OS-level file and network isolation.
// Writer's sw/inc/linkenum.hxx and its options dialog assign the Never setting the value 0.
const profile = `<oor:items xmlns:oor="http://openoffice.org/2001/registry">
${item('Common/Security/Scripting', 'DisableMacrosExecution', true)}
${item('Common/Security/Scripting', 'MacroSecurityLevel', 3)}
${item('Common/Security/Scripting', 'BlockUntrustedRefererLinks', true)}
${item('Common/Security/Scripting', 'DisableActiveContent', true)}
${item('Security/Net', 'AllowInsecureProtocols', false)}
${item('Writer/Content/Update', 'Link', 0)}
${item('Writer/Content/Update', 'Field', false)}
${item('Writer/Content/Update', 'Chart', false)}
<item oor:path="/org.openoffice.Office.Jobs/Jobs/org.openoffice.Office.Jobs:Job['UpdateCheck']/Arguments"><prop oor:name="AutoCheckEnabled" oor:op="fuse"><value>false</value></prop></item>
</oor:items>`;

async function runConverter(root: string, executable: string, signal: AbortSignal) {
	signal.throwIfAborted();
	const child = spawn(
		executable,
		[
			`-env:UserInstallation=${pathToFileURL(join(root, 'profile')).href}`,
			'--headless',
			'--nologo',
			'--nodefault',
			'--norestore',
			'--nofirststartwizard',
			'--infilter=MS Word 97',
			'--convert-to',
			'docx:Office Open XML Text',
			'--outdir',
			'output',
			'input.doc',
		],
		{
			cwd: root,
			detached: true,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: {
				PATH: process.env.PATH,
				HOME: root,
				CFFIXED_USER_HOME: root,
				XDG_CACHE_HOME: join(root, 'cache'),
				XDG_CONFIG_HOME: join(root, 'config'),
				XDG_DATA_HOME: join(root, 'data'),
				TMPDIR: join(root, 'tmp'),
				TMP: join(root, 'tmp'),
				TEMP: join(root, 'tmp'),
				SAL_DISABLE_USERMIGRATION: '1',
			},
		},
	);
	// Drain both pipes even on verbose failures. Retain only diagnostic presence, never document text.
	let diagnostic = false;
	const noteDiagnostic = () => {
		diagnostic = true;
	};
	child.stdout.on('data', noteDiagnostic);
	child.stderr.on('data', noteDiagnostic);
	const kill = () => {
		if (!child.pid) return;
		try {
			process.kill(-child.pid, 'SIGKILL');
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ESRCH') child.kill('SIGKILL');
		}
		child.stdout.destroy();
		child.stderr.destroy();
	};
	signal.addEventListener('abort', kill, { once: true });
	try {
		const result = await new Promise<{ code: number | null; failure?: Error }>((resolve) => {
			let settled = false;
			const done = (value: { code: number | null; failure?: Error }) => {
				if (settled) return;
				settled = true;
				child.off('error', onError);
				child.off('close', onClose);
				resolve(value);
			};
			const onError = (failure: Error) => done({ code: null, failure });
			const onClose = (code: number | null) => done({ code });
			child.once('error', onError);
			child.once('close', onClose);
		});
		signal.throwIfAborted();
		if ((result.failure as NodeJS.ErrnoException | undefined)?.code === 'ENOENT')
			throw new WordDocumentError(missingConverter);
		if (result.failure || result.code !== 0) {
			throw new WordDocumentError(
				`LibreOffice conversion failed (exit ${result.code ?? 'unknown'}${diagnostic ? ', diagnostics withheld' : ''})`,
				{ kind: 'runtime' },
			);
		}
	} finally {
		signal.removeEventListener('abort', kill);
	}
}

async function readOutput(directory: string, signal: AbortSignal) {
	if (!(await lstat(directory)).isDirectory())
		throw new WordDocumentError('Invalid LibreOffice output directory', { kind: 'runtime' });
	const path = join(directory, 'input.docx');
	if (!(await lstat(path)).isFile())
		throw new WordDocumentError('LibreOffice conversion could not produce a readable .docx', { kind: 'runtime' });
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = await file.stat();
		const { size } = stat;
		// Check the opened file, then read at most its measured size even if the path changes.
		if (!stat.isFile() || !size || size > maxBytes)
			throw new WordDocumentError('Invalid or oversized LibreOffice output (16 MiB limit)', { kind: 'runtime' });
		const result = new Uint8Array(size);
		for (let offset = 0; offset < size; ) {
			signal.throwIfAborted();
			const { bytesRead } = await file.read(result, offset, size - offset, offset);
			if (!bytesRead) throw new WordDocumentError('Incomplete LibreOffice output', { kind: 'runtime' });
			offset += bytesRead;
		}
		if ((await file.stat()).size !== size)
			throw new WordDocumentError('LibreOffice output changed during read', { kind: 'runtime' });
		return result;
	} finally {
		await file.close();
	}
}

export async function convertLegacyWordToDocx(
	data: Uint8Array,
	options: { signal?: AbortSignal; executable?: string; timeoutMs?: number } = {},
): Promise<Uint8Array> {
	options.signal?.throwIfAborted();
	// A POSIX process group permits cancellation of the launcher and its converter.
	// Do not start a Windows launcher whose descendants this adapter cannot stop reliably.
	if (process.platform === 'win32')
		throw new WordDocumentError(
			'Native legacy .doc conversion requires a POSIX host; convert the document to .docx first',
		);
	if (data.byteLength < 1) throw new WordDocumentError('Legacy .doc input is empty');
	if (data.byteLength > maxBytes) throw new WordDocumentError('Legacy .doc exceeds the 16 MiB input limit');
	const timeout = options.timeoutMs ?? 30_000;
	if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647)
		throw new WordDocumentError('Invalid LibreOffice timeout');
	const deadline = AbortSignal.timeout(timeout);
	const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
	let root: string | undefined;
	try {
		signal.throwIfAborted();
		const input = new Uint8Array(data);
		root = await mkdtemp(join(tmpdir(), 'woctl-word-')); // mkdtemp creates a private 0700 directory.
		const user = join(root, 'profile', 'user');
		await mkdir(user, { recursive: true, mode: 0o700 });
		await mkdir(join(root, 'output'), { mode: 0o700 });
		await mkdir(join(root, 'tmp'), { mode: 0o700 });
		await writeFile(join(user, 'registrymodifications.xcu'), profile, { mode: 0o600 });
		await writeFile(join(root, 'input.doc'), input, { mode: 0o600, signal });
		await runConverter(root, options.executable ?? 'soffice', signal);
		const result = await readOutput(join(root, 'output'), signal);
		signal.throwIfAborted();
		return result;
	} catch (error) {
		if (signal.aborted) {
			if (options.signal?.aborted && signal.reason === options.signal.reason) throw signal.reason;
			throw new WordDocumentError('LibreOffice conversion timed out', { kind: 'runtime' });
		}
		if (error instanceof WordDocumentError) throw error;
		throw new WordDocumentError('LibreOffice conversion could not produce a readable .docx', { kind: 'runtime' });
	} finally {
		if (root) {
			try {
				await rm(root, { recursive: true, force: true });
			} catch {
				// Ignore cleanup errors so primary conversion errors are never masked.
			}
		}
	}
}
