import { getTranslations } from 'next-intl/server';
import { Onboarding } from '@/features/onboarding/onboarding';

export const generateMetadata = async () => ({ title: (await getTranslations('onboarding'))('title') });
export default function Page() { return <Onboarding />; }
