'use client';

import { create } from 'zustand';

interface UiStoreState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  postLoginLiquidReveal: boolean;
  toggleSidebarCollapsed: () => void;
  setMobileNavOpen: (open: boolean) => void;
  triggerPostLoginLiquidReveal: () => void;
  clearPostLoginLiquidReveal: () => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  postLoginLiquidReveal: false,
  toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  triggerPostLoginLiquidReveal: () => set({ postLoginLiquidReveal: true }),
  clearPostLoginLiquidReveal: () => set({ postLoginLiquidReveal: false }),
}));
