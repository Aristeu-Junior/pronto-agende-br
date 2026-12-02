import React from 'react';
import { SignOut, X } from '@phosphor-icons/react';
import ThemeToggle from './ThemeToggle';
import { LandingPricingSection } from './LandingPricingAndFaq';

/** Tela cheia quando o teste de 7 dias acaba: mostra os planos e leva a assinar. */
export const TrialEndedScreen: React.FC<{ email: string; onSignOut: () => void }> = ({ email, onSignOut }) => (
  <main className="min-h-[100dvh] bg-stone-950 px-4 pb-12 pt-20 sm:py-12">
    <ThemeToggle floating />
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-stone-100 sm:text-3xl">Seu teste de 7 dias terminou</h1>
        <p className="mx-auto max-w-xl text-sm text-stone-300">
          Seus clientes, agenda e caixa continuam guardados. Escolha um plano para voltar a usar na hora.
        </p>
        <p className="text-xs text-stone-400">{email}</p>
      </div>
      <LandingPricingSection mode="upgrade" />
      <div className="text-center">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-800 px-4 py-2.5 text-sm font-semibold text-stone-300 cursor-pointer"
        >
          <SignOut className="h-4 w-4" /> Sair
        </button>
      </div>
    </div>
  </main>
);

/** Faixa no topo do app durante o teste. Abre os planos sem tirar a pessoa da tela. */
export const TrialBanner: React.FC<{ daysLeft: number; onOpenPlans: () => void }> = ({ daysLeft, onOpenPlans }) => (
  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950 px-4 py-2.5 text-xs font-medium text-stone-100">
    <span>
      {daysLeft <= 0
        ? 'Seu teste termina hoje.'
        : daysLeft === 1
          ? 'Falta 1 dia de teste.'
          : `Faltam ${daysLeft} dias de teste.`}{' '}
      Assine para não perder o acesso.
    </span>
    <button
      type="button"
      onClick={onOpenPlans}
      className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 cursor-pointer"
    >
      Ver planos
    </button>
  </div>
);

export const PlansOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="Planos"
    className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/95 px-4 py-10"
  >
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-800 px-3 py-2 text-xs font-semibold text-stone-300 cursor-pointer"
        >
          <X className="h-4 w-4" /> Fechar
        </button>
      </div>
      <LandingPricingSection mode="upgrade" />
    </div>
  </div>
);
