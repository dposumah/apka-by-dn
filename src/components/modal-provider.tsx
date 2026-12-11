'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FilePreviewModal } from '@/components/shared/FilePreviewModal';

type ModalContextType = {
  confirm: (message: string, title?: string, confirmText?: string, cancelText?: string) => Promise<boolean>;
  alert: (message: string, title?: string) => Promise<void>;
  preview: (url: string, title?: string) => void;
};

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    type: 'alert' | 'confirm';
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    resolve: ((value: boolean | void) => void) | null;
  }>({
    isOpen: false,
    type: 'alert',
    title: '',
    message: '',
    confirmText: 'OK',
    cancelText: 'Batal',
    resolve: null,
  });

  const [previewState, setPreviewState] = useState<{
    isOpen: boolean;
    url: string;
    title: string;
  }>({
    isOpen: false,
    url: '',
    title: 'Pratinjau Berkas',
  });

  const confirm = (message: string, title = 'Konfirmasi', confirmText = 'Ya, Lanjutkan', cancelText = 'Batal'): Promise<boolean> => {
    return new Promise((resolve) => {
      setModalState({
        isOpen: true,
        type: 'confirm',
        title,
        message,
        confirmText,
        cancelText,
        resolve: resolve as any,
      });
    });
  };

  const alert = (message: string, title = 'Informasi'): Promise<void> => {
    return new Promise((resolve) => {
      setModalState({
        isOpen: true,
        type: 'alert',
        title,
        message,
        confirmText: 'OK',
        cancelText: '',
        resolve: resolve as any,
      });
    });
  };

  const preview = (url: string, title = 'Pratinjau Berkas') => {
    if (!url) return;
    setPreviewState({
      isOpen: true,
      url,
      title,
    });
  };

  const handleClose = (value: boolean) => {
    setModalState((prev) => ({ ...prev, isOpen: false }));
    if (modalState.resolve) {
      modalState.resolve(value);
    }
  };

  const handleClosePreview = () => {
    setPreviewState((prev) => ({ ...prev, isOpen: false }));
  };

  // Intercept global clicks on uploaded file links to display them in a modal popup
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a') as HTMLAnchorElement | null;
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href) return;

      const lowerHref = href.toLowerCase().trim();

      // Do not intercept if inside FilePreviewModal, has download attribute, data-no-preview,
      // or uses messaging / non-document protocols (whatsapp:, wa.me, mailto:, tel:, etc.)
      if (
        anchor.closest('.file-preview-modal') ||
        anchor.hasAttribute('download') ||
        anchor.getAttribute('data-no-preview') === 'true' ||
        lowerHref.startsWith('whatsapp:') ||
        lowerHref.startsWith('https://wa.me/') ||
        lowerHref.startsWith('http://wa.me/') ||
        lowerHref.startsWith('https://api.whatsapp.com/') ||
        lowerHref.startsWith('mailto:') ||
        lowerHref.startsWith('tel:') ||
        lowerHref.startsWith('#')
      ) {
        return;
      }

      // Check only base URL without query string for storage host/path detection
      // so query parameters (e.g. ?text=...supabase.co...) are never misidentified as file links
      const basePathHref = lowerHref.split('?')[0];
      const isStorage = 
        basePathHref.startsWith('/api/local-files/') ||
        basePathHref.includes('/storage/v1/object/public/') ||
        basePathHref.includes('/attachments/') ||
        basePathHref.includes('/receipts/') ||
        basePathHref.startsWith('/uploads/') ||
        basePathHref.includes('supabase.co');

      const isDocument = /\.(pdf|png|jpe?g|webp|gif|svg|bmp)$/i.test(basePathHref);
      const isBlobOrData = href.startsWith('blob:') || href.startsWith('data:image/') || href.startsWith('data:application/pdf');

      // Do not intercept internal routes like /portal/rekap/[id]/pdf
      const isInternalPrintRoute = href.includes('/rekap/') && href.includes('/pdf');

      if ((isStorage || isDocument || isBlobOrData) && !isInternalPrintRoute && !href.startsWith('/portal/') && !href.startsWith('/fasilitator/')) {
        e.preventDefault();
        e.stopPropagation();

        let title = 
          anchor.getAttribute('data-preview-title') || 
          anchor.getAttribute('title') || 
          anchor.innerText?.trim() || 
          'Pratinjau Berkas';

        if (!title || title.length > 60 || title.includes('\n')) {
          title = 'Pratinjau Berkas';
        }

        preview(href, title);
      }
    };

    document.addEventListener('click', handleGlobalClick, true);
    return () => {
      document.removeEventListener('click', handleGlobalClick, true);
    };
  }, []);

  return (
    <ModalContext.Provider value={{ confirm, alert, preview }}>
      {children}
      <Dialog open={modalState.isOpen} onOpenChange={(open) => {
        if (!open) handleClose(false);
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{modalState.title}</DialogTitle>
            <DialogDescription className="pt-2">{modalState.message}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-end gap-2 mt-4">
            {modalState.type === 'confirm' && (
              <Button type="button" variant="outline" onClick={() => handleClose(false)}>
                {modalState.cancelText}
              </Button>
            )}
            <Button type="button" onClick={() => handleClose(true)}>
              {modalState.confirmText}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FilePreviewModal
        isOpen={previewState.isOpen}
        onClose={handleClosePreview}
        title={previewState.title}
        url={previewState.url}
      />
    </ModalContext.Provider>
  );
}

export const useModal = () => {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModal must be used within a ModalProvider');
  }
  return context;
};
