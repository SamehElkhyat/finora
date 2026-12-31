import { getTranslations } from 'next-intl/server';
import { Dashboard } from '@/features/dashboard/dashboard';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('dashboard') });
export default function Page() { return <Dashboard />; }
