import { getTranslations } from 'next-intl/server';
import { SimulatorPage } from '@/features/planning/simulator-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('simulator') });
export default function Page() { return <SimulatorPage />; }
