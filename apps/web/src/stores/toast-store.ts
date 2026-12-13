'use client';

import { create } from 'zustand';

export type ToastVariant = 'default' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastState {
  toasts: ToastItem[];
  push: (
    toast: Omit<ToastItem, 'id' | 'variant'> & { variant?: ToastVariant; durationMs?: number },
  ) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: ({ title, description, variant = 'default', durationMs = 5000 }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-4), { id, title, description, variant }],
    }));

    if (durationMs > 0) {
      const timer = setTimeout(() => {
        activeTimers.delete(id);
        set((state) => ({
          toasts: state.toasts.filter((item) => item.id !== id),
        }));
      }, durationMs);
      activeTimers.set(id, timer);
    }

    return id;
  },
  dismiss: (id) => {
    const timer = activeTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      activeTimers.delete(id);
    }
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    }));
  },
  clear: () => {
    for (const timer of activeTimers.values()) {
      clearTimeout(timer);
    }
    activeTimers.clear();
    set({ toasts: [] });
  },
}));

export const toast = {
  info: (title: string, description?: string) =>
    useToastStore.getState().push({ title, description, variant: 'default' }),
  success: (title: string, description?: string) =>
    useToastStore.getState().push({ title, description, variant: 'success' }),
  warning: (title: string, description?: string) =>
    useToastStore.getState().push({ title, description, variant: 'warning' }),
  error: (title: string, description?: string) =>
    useToastStore.getState().push({ title, description, variant: 'error' }),
};
