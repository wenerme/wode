import type { ReactNode } from 'react';
import { WorkspaceShell } from '../WorkspaceShell';

export default function Layout({ children }: { children: ReactNode }) {
	return <WorkspaceShell>{children}</WorkspaceShell>;
}

export const getConfig = () => ({ render: 'static' }) as const;
