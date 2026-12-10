import { Link } from 'waku/router/client';

export default function Projects() {
	return (
		<main>
			<title>Workspace projects · Wode</title>
			<Link to='/'>Wode home</Link>
			<h1>Workspace projects</h1>
			<ul>
				<li>
					<a href='https://github.com/wenerme/wode/tree/develop/apps/woctl'>woctl</a> — service-oriented command-line
					tools
				</li>
				<li>
					<a href='https://github.com/wenerme/wode/tree/develop/packages/wener-client'>@wener/client</a> — typed API
					clients
				</li>
				<li>
					<a href='https://github.com/wenerme/wode/tree/develop/packages/wener-miniquery'>MiniQuery</a> — parse, format,
					and evaluate queries
				</li>
			</ul>
		</main>
	);
}

// Exercise the deployed SSR and RSC handler rather than another prerendered document.
export const getConfig = () => ({ render: 'dynamic' }) as const;
