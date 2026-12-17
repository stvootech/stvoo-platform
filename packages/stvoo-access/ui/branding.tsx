import {DEFAULT_LOGO_DATA_URL} from '../default-logo.mjs';
import {BUSINESS_PRODUCT_NAME,businessDisplayName} from '../business-branding.mjs';
import {authScene,modularAuthScene} from './auth-scene.mjs';

export const workspaceAuthProducts = {
 business: { name: BUSINESS_PRODUCT_NAME, iconUrl: '/api/branding/logo', scene: authScene },
 modular: { name: 'Stvoo Modular', iconUrl: '/api/auth/workspace-logo', scene: modularAuthScene },
} as const;
export type WorkspaceAuthProduct = keyof typeof workspaceAuthProducts;
export function workspaceAuthBranding(headers:Pick<Headers,'get'>) {
 if(headers.get('x-stvoo-workspace-auth')!=='1')return null;
 const key=headers.get('x-stvoo-workspace-product');
 if(!key||!Object.hasOwn(workspaceAuthProducts,key))return null;
 const product=key as WorkspaceAuthProduct;
 const defaults=workspaceAuthProducts[product];
 let name:string=defaults.name;
 try{
  const saved=decodeURIComponent(headers.get('x-stvoo-workspace-name')??'').trim();
  if(saved&&saved.length<=100)name=product==='business'?businessDisplayName(saved):saved;
 }catch{/* fall back to the product's name */}
 const logoDataUrl=headers.get('x-stvoo-workspace-logo')==='1'?defaults.iconUrl:undefined;
 return {name,logoDataUrl,product,iconUrl:defaults.iconUrl};
}

export type AuthBranding = {name:string;logoDataUrl?:string|null};

/** One identity renderer for client and Web entry points. */
export function BrandLogo({branding,compact=false,showSubtitle=false,className=''}:{branding:AuthBranding;compact?:boolean;showSubtitle?:boolean;className?:string}) {
 const stvooBrand=branding.name.toLowerCase()==='stvoo'&&(!branding.logoDataUrl||branding.logoDataUrl===DEFAULT_LOGO_DATA_URL);
 if(stvooBrand&&!compact)return <div className={`flex shrink-0 flex-col justify-center ${className}`}><img src="/stvoo-wordmark.svg" alt="Stvoo" width={128} height={27} className="h-auto w-[104px] sm:w-32"/>{showSubtitle&&<p className="mt-2 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">Operations workspace</p>}</div>;
 return <div className={`flex items-center gap-2 ${className}`}><div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200"><img src={branding.logoDataUrl||DEFAULT_LOGO_DATA_URL} alt={`${branding.name} logo`} className="h-8 w-8 object-contain"/></div>{!compact&&<div className="leading-tight"><p className="text-lg font-bold tracking-normal text-slate-950">{branding.name}</p>{showSubtitle&&<p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-400">Operations CRM</p>}</div>}</div>;
}

/** Shared attribution, including its destination and explicit image dimensions. */
export function PoweredByFooter({className='',useLogoMark=false}:{className?:string;useLogoMark?:boolean}={}) {
 return <footer className={`site-footer flex items-center justify-center text-[10px] leading-[1.8] text-[#7b879a] ${className}`}><a href="https://stvoo.com" target="_blank" rel="noopener noreferrer" aria-label="Powered by Stvoo" className="inline-flex items-center gap-[6px]"><span>Powered by</span>{useLogoMark ? <><img src={DEFAULT_LOGO_DATA_URL} alt="" width={14} height={14}/><strong>stvoo</strong></> : <img src="/stvoo-wordmark.svg" alt="Stvoo" width={64} height={14} className="block h-[14px] w-auto"/>}</a></footer>;
}
