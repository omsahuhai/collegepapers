'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function ShareRedirectClient({ targetUrl }) {
  const router = useRouter();

  useEffect(() => {
    if (!targetUrl || targetUrl === '#') return;
    router.replace(targetUrl);
  }, [router, targetUrl]);

  return null;
}
