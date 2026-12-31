import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ResetPasswordForm } from '@/features/auth/auth-forms';

export const generateMetadata = async () => ({ title: (await getTranslations('auth'))('resetTitle') });
export default function Page() { return <Suspense><ResetPasswordForm /></Suspense>; }
