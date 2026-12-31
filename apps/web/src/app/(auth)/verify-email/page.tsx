import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { VerifyEmail } from '@/features/auth/auth-forms';

export const generateMetadata = async () => ({ title: (await getTranslations('auth'))('verifyTitle') });
export default function Page() { return <Suspense><VerifyEmail /></Suspense>; }
