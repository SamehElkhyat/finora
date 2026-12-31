import { getTranslations } from 'next-intl/server';
import { ExpensesPage } from '@/features/records/expenses-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('expenses') });
export default function Page() { return <ExpensesPage />; }
