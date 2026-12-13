import { Link } from 'waku/router/client';

export default function Home() {
	return (
		<main>
			<title>Wode</title>
			<header>
				<h1>Wode</h1>
				<p>Open-source tools and libraries for building web apps, command-line tools, and API clients.</p>
				<a href='https://github.com/wenerme/wode'>Browse the repository ↗</a>
			</header>
			<nav aria-label='Project links'>
				<ul>
					<li>
						<Link to='/projects'>Explore the workspace</Link>
					</li>
					<li>
						<a href='https://wenerme.github.io/wode/'>UI component catalog ↗</a>
					</li>
					<li>
						<a href='https://apis.wener.me/'>Wener APIs ↗</a>
					</li>
				</ul>
			</nav>
		</main>
	);
}

export const getConfig = () => ({ render: 'static' }) as const;
