import { getTranslations } from 'next-intl/server';
import { RegisterForm } from '@/features/auth/auth-forms';

export const generateMetadata = async () => ({ title: (await getTranslations('auth'))('register') });
export default function Page() { return <RegisterForm />; }
