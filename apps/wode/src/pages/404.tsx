import { ConsolePage } from '@wener/ui/console-shell';
import { Link } from 'waku/router/client';

export default function NotFound() {
	return (
		<ConsolePage title='Page not found'>
			<title>Page not found · Wode</title>
			<Link to='/' className='link link-hover'>
				Back to the overview
			</Link>
		</ConsolePage>
	);
}

export const getConfig = () => ({ render: 'static' }) as const;
