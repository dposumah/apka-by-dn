'use client';

import { SessionProvider } from 'next-auth/react';
import { ToastProvider } from '@/components/ui/toast';
import { ModalProvider } from '@/components/modal-provider';
import { OfflineModeBadge } from '@/components/offline-mode-badge';
import React from 'react';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ModalProvider>
        <ToastProvider>
          {children}
          <OfflineModeBadge />
        </ToastProvider>
      </ModalProvider>
    </SessionProvider>
  );
}
