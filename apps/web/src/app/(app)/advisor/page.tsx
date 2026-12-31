import { getTranslations } from 'next-intl/server';
import { AdvisorPage } from '@/features/advisor/advisor-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('advisor') });
export default function Page() { return <AdvisorPage />; }
