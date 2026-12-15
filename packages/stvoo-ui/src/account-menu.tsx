import { forwardRef, type ReactNode, type ButtonHTMLAttributes, type AnchorHTMLAttributes } from 'react';
import { Button } from './button';
import { cn } from './cn';

export const accountMenuUI=Object.freeze({
  item:'focus-ring flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950'
});
export function AccountProfileIcon() {
  return <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>;
}
function LogoutIcon({menu=false}: {menu?:boolean}) {
  return <svg className={menu?'h-4 w-4':'h-5 w-5'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>;
}
// No browser framework dependency: native HTML apps server-render exactly the
// same markup. React consumers retain their own navigation/logout handlers.
export const AccountMenu=forwardRef<HTMLDetailsElement,{name:string;initials:string;children:ReactNode}>(
  function AccountMenu({name,initials,children},ref) {
    return <details ref={ref} className="group relative">
      <summary aria-label={`${name} account menu`} className="focus-ring flex cursor-pointer list-none items-center gap-2 rounded-full border border-slate-200 bg-white p-1 shadow-sm transition hover:bg-slate-50 sm:py-1 sm:pl-1 sm:pr-3 [&::-webkit-details-marker]:hidden">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{initials}</span>
        <span className="hidden max-w-48 truncate text-sm font-semibold text-slate-800 sm:block">{name}</span>
        <svg className="hidden h-4 w-4 text-slate-400 transition group-open:rotate-180 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </summary>
      <div className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
        <div className="border-b border-slate-100 px-3 py-2 sm:hidden"><p className="truncate text-sm font-semibold text-slate-950">{name}</p></div>
        {children}
      </div>
    </details>;
  }
);
export function AccountProfileLink({className,children='Profile',href='/profile',...props}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} href={href} className={cn(accountMenuUI.item,className)}><AccountProfileIcon/>{children}</a>;
}
export function AccountLogoutButton({placement='toolbar',className,...props}: ButtonHTMLAttributes<HTMLButtonElement>&{placement?:'toolbar'|'menu'}) {
  if(placement==='menu')return <button type="button" {...props} className={cn('focus-ring flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-60 sm:hidden',className)}><LogoutIcon menu/>Log out</button>;
  return <Button type="button" {...props} size="icon" variant="ghost" aria-label="Log out" className={cn('hidden sm:inline-flex',className)}><LogoutIcon/></Button>;
}
