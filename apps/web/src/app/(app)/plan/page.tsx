import { getTranslations } from 'next-intl/server';
import { PlanPage } from '@/features/planning/plan-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('plan') });
export default function Page() { return <PlanPage />; }
