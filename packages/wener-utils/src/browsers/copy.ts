import type { MaybePromise } from '../asyncs/MaybePromise';

// https://gist.github.com/rproenca/64781c6a1329b48a455b645d361a9aa3
function copyWithLegacyCommand(text: string) {
	const textArea = document.createElement('textarea');
	textArea.value = text;
	document.body.appendChild(textArea);
	try {
		if (/ipad|iphone/i.test(navigator.userAgent)) {
			const selection = window.getSelection();
			if (selection === null) {
				throw new Error('Unable to select text for clipboard copy');
			}
			const range = document.createRange();
			range.selectNodeContents(textArea);
			selection.removeAllRanges();
			selection.addRange(range);
			textArea.setSelectionRange(0, 999999);
		} else {
			textArea.select();
		}
		if (!document.execCommand('copy')) {
			throw new Error('Clipboard copy command failed');
		}
	} finally {
		textArea.parentNode?.removeChild(textArea);
	}
}

/**
 * Write text to clipboard
 * @param content content
 */
export function copy(content: string): MaybePromise<void> {
	if (window.navigator?.clipboard?.writeText) {
		return window.navigator.clipboard.writeText(content);
	}
	return copyWithLegacyCommand(content);
}
