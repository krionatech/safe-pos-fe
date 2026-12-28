'use client';

import { useCallback } from 'react';
import type { Bill } from '@/types/api';
import { printReceiptDirect } from '@/lib/print/directPrinter';
import { useToast } from '@/hooks/useToast';

export function useReceiptPrint(bill: Bill) {
  const toast = useToast();

  const printNow = useCallback(async () => {
    try {
      const connection = await printReceiptDirect(bill);

      toast.success(
        connection === 'qz'
          ? 'Receipt sent to printer.'
          : 'Receipt sent to Android printer.'
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Direct printing failed.'
      );
    }
  }, [bill, toast]);

  // Do not automatically print when the receipt animation finishes.
  const onFeedEnd = useCallback(() => {}, []);

  return { printNow, onFeedEnd };
}