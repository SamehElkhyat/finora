import { getTranslations } from 'next-intl/server';
import { GoalsPage } from '@/features/planning/goals-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('goals') });
export default function Page() { return <GoalsPage />; }
