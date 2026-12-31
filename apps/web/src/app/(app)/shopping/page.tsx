import { getTranslations } from 'next-intl/server';
import { ShoppingPage } from '@/features/planning/shopping-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('shopping') });
export default function Page() { return <ShoppingPage />; }
