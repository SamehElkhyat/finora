import { getTranslations } from 'next-intl/server';
import { WishlistPage } from '@/features/planning/wishlist-page';

export const generateMetadata = async () => ({ title: (await getTranslations('nav'))('wishlist') });
export default function Page() { return <WishlistPage />; }
