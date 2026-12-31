import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { LoginForm } from '@/features/auth/auth-forms';

export const generateMetadata = async () => ({ title: (await getTranslations('auth'))('login') });
export default function Page() { return <Suspense><LoginForm /></Suspense>; }
