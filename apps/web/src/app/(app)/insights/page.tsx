import { getTranslations } from 'next-intl/server';
import { ReportsPage } from '@/features/reports/reports-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('insights') });
export default function Page() { return <ReportsPage />; }
