"use client";
import {createContext,useContext,type ReactNode} from 'react';
import {authScene} from './auth-scene.mjs';
import {BrandLogo,PoweredByFooter,type AuthBranding} from './branding';
type Chrome = AuthBranding & { scene?: ReactNode };
const Context=createContext<Chrome>({name:'Stvoo'});
export const AuthChromeProvider=Context.Provider;
export const useAppBranding=()=>useContext(Context);
export function AuthPageCard({children,title,description}:{children:ReactNode;title?:string;description?:ReactNode}){
 const chrome=useContext(Context);
 return <main className="auth-shell"><section className="auth-entry" aria-label="Account access"><div className="auth-entry-top"><BrandLogo branding={chrome}/><span className="auth-context">WORKSPACE ACCESS</span></div><div className="auth-entry-main"><p className="auth-eyebrow">YOUR WORK, ALL IN ONE PLACE</p><h1>{title||'Welcome back.'}</h1><p className="auth-description">{description||'Sign in to your workspace.'}</p>{children}</div><PoweredByFooter className="auth-entry-footer" useLogoMark={Boolean(chrome.scene)}/></section>{chrome.scene ? <aside className="auth-scene" aria-label="Modular workspace">{chrome.scene}</aside> : <aside className="auth-scene" aria-label="A connected workspace" dangerouslySetInnerHTML={{__html:authScene}}/>}</main>;
}
