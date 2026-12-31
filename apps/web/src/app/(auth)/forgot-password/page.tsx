import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from '@/features/auth/auth-forms';

export const generateMetadata = async () => ({ title: (await getTranslations('auth'))('forgotTitle') });
export default function Page() { return <ForgotPasswordForm />; }
