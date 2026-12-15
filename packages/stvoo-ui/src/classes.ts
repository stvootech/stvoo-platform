import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'icon';
export function buttonClassName({variant='primary',size='md',className}: {variant?:ButtonVariant;size?:ButtonSize;className?:string} = {}) {
  return cn(
    'focus-ring inline-flex items-center justify-center gap-2 rounded-lg font-medium transition duration-200 disabled:cursor-not-allowed disabled:opacity-60',
    size==='sm' && 'h-9 px-3 text-sm',
    size==='md' && 'h-11 px-4 text-sm',
    size==='icon' && 'h-10 w-10',
    variant==='primary' && 'bg-brand-500 text-white shadow-sm hover:bg-brand-600',
    variant==='secondary' && 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
    variant==='ghost' && 'text-slate-600 hover:bg-slate-100 hover:text-slate-950',
    variant==='danger' && 'bg-red-600 text-white hover:bg-red-700',
    className
  );
}
export const inputClassName='focus-ring h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm transition placeholder:text-slate-400 hover:border-slate-300';
export const badgeTones={
  blue:'bg-brand-50 text-brand-700 ring-brand-100', cyan:'bg-cyan-50 text-cyan-700 ring-cyan-100',
  fuchsia:'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-100', rose:'bg-rose-50 text-rose-700 ring-rose-100',
  green:'bg-emerald-50 text-emerald-700 ring-emerald-100', amber:'bg-amber-50 text-amber-700 ring-amber-100',
  red:'bg-red-50 text-red-700 ring-red-100', slate:'bg-slate-100 text-slate-700 ring-slate-200',
  violet:'bg-indigo-50 text-indigo-700 ring-indigo-100'
};
// Shared application frame for React and native HTML consumers. Routes,
// permissions and handlers stay in each app; layout lives here.
export const applicationUI=Object.freeze({
  root:'stvoo-application', header:'stvoo-application-header', headerRow:'stvoo-application-header-row', main:'stvoo-application-main',
  navigation:'stvoo-application-navigation', navigationRow:'stvoo-application-navigation-row',
  navigationContext:'flex shrink-0 items-center gap-2',
  navigationIcon:'grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600',
  navigationLabel:'whitespace-nowrap text-sm font-bold text-slate-950',
  navigationLinks:'flex min-w-max items-center gap-1',
  search:'focus-ring h-9 min-w-0 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-700 shadow-sm placeholder:text-slate-400',
  profile:'focus-ring inline-flex h-10 items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-3 text-sm font-semibold text-slate-800 shadow-sm',
  avatar:'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700',
  brand:'h-auto w-[104px] sm:w-32',
  footer:'border-t border-slate-100 bg-white px-4 py-6 text-center text-xs text-slate-400'
});
export function applicationNavClassName(active=false) {
  return cn('focus-ring inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition',
    active?'bg-brand-50 text-brand-700':'text-slate-600 hover:bg-slate-100 hover:text-slate-950');
}
export const pageHeaderUI=Object.freeze({
  root:'mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
  eyebrow:'text-xs font-bold uppercase tracking-[0.16em] text-brand-600',
  title:'mt-1 text-2xl font-semibold tracking-normal text-slate-950 sm:text-3xl',
  description:'mt-2 max-w-2xl text-sm leading-6 text-slate-500', actions:'flex shrink-0 items-center gap-2'
});
// Native HTML consumers use the same primitives without rendering React.
export const nativeUI=Object.freeze({
  button:buttonClassName(), secondaryButton:buttonClassName({variant:'secondary'}), input:inputClassName,
  link:'focus-ring rounded text-sm font-medium text-brand-600 hover:text-brand-700',
  muted:'text-sm leading-6 text-slate-500', surface:'surface',
  cardHeader:'flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4',
  cardContent:'p-5'
});

// Replaced at package build time from the canonical platform wordmark asset.
export const platformLogo: string = '__STVOO_PLATFORM_LOGO__';
