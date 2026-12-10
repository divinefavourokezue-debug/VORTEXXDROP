import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Clock, Download, Home, Settings, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AppView } from '../types/vortexx';
import { VortexxLogo } from './VortexxLogo';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenReceive: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ activeView, onNavigate, onOpenReceive }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'share', label: 'Share' },
    { id: 'receive', label: 'Receive' },
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ];

  const handleNavClick = (id: AppView) => {
    if (id === 'receive') {
      onOpenReceive();
    } else {
      onNavigate(id);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/92 backdrop-blur-xl">
        {/* Refined Royal Blue · Crisp White · Signal Red architectural hairline */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-[#1D4ED8] via-[#FFFFFF] to-[#DC2626]"
        />

        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:h-16">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] rounded-md"
          >
            <VortexxLogo />
          </button>

          {/* Zone 2: Concise single-line nav links (Desktop) */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative py-1.5 text-sm font-bold italic transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] rounded ${
                    active ? 'text-[#0B1F4D]' : 'text-[#1E3A8A]/80 hover:text-[#DC2626]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-[2.5px] rounded-full bg-gradient-to-r from-[#DC2626] to-[#EF4444]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action in Signal Red */}
          <div className="flex items-center shrink-0">
            {!isInstalled && isInstallable ? (
              <button
                type="button"
                onClick={() => install()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2 text-xs sm:text-sm font-bold italic text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-red-600/20"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install App
              </button>
            ) : !isInstalled && isIOS ? (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DC2626]/35 bg-[#FEF2F2] px-4 py-2 text-xs sm:text-sm font-bold italic text-[#DC2626] hover:bg-[#FEE2E2] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install App
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('share')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#DC2626] px-4 py-2 text-xs sm:text-sm font-bold italic text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-red-600/20"
              >
                <ArrowUpFromLine className="h-4 w-4" aria-hidden="true" />
                Send Files
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xl pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {[
            { id: 'home' as AppView, label: 'Home', Icon: Home },
            { id: 'share' as AppView, label: 'Share', Icon: ArrowUpFromLine },
            { id: 'receive' as AppView, label: 'Receive', Icon: ArrowDownToLine },
            { id: 'history' as AppView, label: 'History', Icon: Clock },
            { id: 'settings' as AppView, label: 'Settings', Icon: Settings },
          ].map(({ id, label, Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavClick(id)}
                className={`relative flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  active ? 'text-[#1D4ED8] font-bold' : 'text-[#0B1F4D]/80 hover:text-[#0B1F4D]'
                }`}
              >
                {active && (
                  <span aria-hidden="true" className="absolute top-0 h-0.5 w-8 rounded-full bg-[#DC2626]" />
                )}
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-bold italic leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* iOS Safari Install Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F4D]/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold italic text-[#0B1F4D]">Install VORTEXX DROP</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#0B1F4D] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-2.5 text-sm font-bold text-[#1E293B]">
              <li>1. Tap the Share icon in your Safari toolbar.</li>
              <li>2. Scroll down and select Add to Home Screen.</li>
              <li>3. Tap Add to launch VORTEXX DROP like a native app.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#1D4ED8] py-2.5 text-sm font-bold text-white hover:bg-[#1E40AF] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
