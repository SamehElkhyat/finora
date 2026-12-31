import { getTranslations } from 'next-intl/server';
import { BudgetPage } from '@/features/records/budget-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('budget') });
export default function Page() { return <BudgetPage />; }
