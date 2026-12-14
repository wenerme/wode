import type { ReactNode } from 'react';

export default function Root({ children }: { children: ReactNode }) {
	return (
		<html lang='en'>
			<head>
				<meta charSet='utf-8' />
				<meta name='viewport' content='width=device-width, initial-scale=1' />
				<meta name='color-scheme' content='light dark' />
				<style>{`
					body { margin: 0; font-family: system-ui, sans-serif; line-height: 1.5; }
					main { max-width: 40rem; margin: 0 auto; padding: 3rem 1.25rem; }
					code { font-family: ui-monospace, monospace; }
					a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
				`}</style>
			</head>
			<body>{children}</body>
		</html>
	);
}

export const getConfig = async () => {
	return { render: 'static' } as const;
};
