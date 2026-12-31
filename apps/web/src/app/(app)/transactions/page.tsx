import { getTranslations } from 'next-intl/server';
import { TransactionsPage } from '@/features/records/transactions-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('transactions') });
export default function Page() { return <TransactionsPage />; }
