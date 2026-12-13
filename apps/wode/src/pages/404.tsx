export default function NotFound() {
	return (
		<main>
			<title>Page not found · Wode</title>
			<h1>Page not found</h1>
			<a href='/'>Back to Wode</a>
		</main>
	);
}

export const getConfig = () => ({ render: 'static' }) as const;
