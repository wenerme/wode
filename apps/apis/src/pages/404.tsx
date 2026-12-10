export default function NotFoundPage() {
	return (
		<main>
			<title>Not Found - Wener APIs</title>
			<h1>404 Not Found</h1>
			<p>
				This page does not exist. <a href='/'>Back to Wener APIs</a>
			</p>
		</main>
	);
}

export const getConfig = async () => {
	return { render: 'static' } as const;
};
