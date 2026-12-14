import { useEffect, useState } from 'react';
import { expect, test } from 'vitest';
import { renderReactNodeToMarkdown } from './renderReactNodeToMarkdown';
import { renderReactNodeToText } from './renderReactNodeToText';

test('renderText', async () => {
	expect(
		renderReactNodeToText(
			<>
				Hello World!
				<br />
				My name is <strong>Wener</strong>.
			</>,
		),
	).toBe('Hello World!\nMy name is Wener.');
	expect(
		renderReactNodeToMarkdown(
			<>
				Hello World!
				<br />
				My name is <strong>Wener</strong>.
			</>,
		),
	).toBe('Hello World!\nMy name is **Wener**.');

	// https://github.com/pmndrs/react-nil
	const { flushSync, render } = await import('./render');
	const container = flushSync(() => render(<span data-value='first'>Hello</span>));
	expect(container.head).toMatchObject({
		type: 'span',
		props: { 'data-value': 'first' },
	});

	flushSync(() => render(<strong>Updated</strong>));
	expect(container.head).toMatchObject({ type: 'strong' });
	flushSync(() => render(null));
	expect(container.head).toBeNull();

	const ele = (
		<>
			<StateComp />
			Hello World!
			<br />
			My name is <strong>Wener</strong>.
		</>
	);

	const { render: renderDom } = await import('@testing-library/react');
	const { container: dom, rerender, unmount } = renderDom(ele);
	try {
		rerender(ele);
		expect(dom.textContent).toContain('Value: 1');
	} finally {
		unmount();
	}
});

const StateComp = () => {
	const [value, setValue] = useState(0);
	const [count, setCount] = useState(0);
	useEffect(() => {
		setValue((v) => v + 1);
	}, []);
	useEffect(() => {
		const hdr = setInterval(() => {
			setCount((c) => c + 1);
		}, 50);
		return () => {
			clearInterval(hdr);
		};
	}, []);
	return (
		<span>
			Value: {value} Count: {count}
		</span>
	);
};
