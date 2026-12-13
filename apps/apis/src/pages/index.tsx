export default function HomePage() {
	return (
		<main>
			<title>Wener APIs</title>
			<h1>Wener APIs</h1>
			<p>Stateless public API endpoints.</p>
			<h2>Routes</h2>
			<ul>
				<li>
					<a href='/api/live'>
						<code>GET /api/live</code>
					</a>{' '}
					health check
				</li>
			</ul>
		</main>
	);
}

export const getConfig = async () => {
	return { render: 'static' } as const;
};
