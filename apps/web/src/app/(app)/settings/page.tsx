import { getTranslations } from 'next-intl/server';
import { SettingsPage } from '@/features/settings/settings-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('settings') });
export default function Page() { return <SettingsPage />; }
