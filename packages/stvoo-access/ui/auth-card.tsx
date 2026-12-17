"use client";
import {createContext,useContext,useState,type ReactNode} from 'react';
import {authScene} from './auth-scene.mjs';
import {BrandLogo,PoweredByFooter,workspaceAuthProducts,type AuthBranding,type WorkspaceAuthProduct} from './branding';
type Chrome = AuthBranding & { product?: WorkspaceAuthProduct; productSlider?: boolean } & { scene?: ReactNode };
const Context=createContext<Chrome>({name:'Stvoo'});
export const AuthChromeProvider=Context.Provider;
export function WorkspaceAuthChrome({branding,children}:{branding:Chrome;children:ReactNode}){
 return <Context.Provider value={branding}>{children}</Context.Provider>;
}
export const useAppBranding=()=>useContext(Context);
const productSlides=Object.values(workspaceAuthProducts);
function AuthProductSlider(){
 const [index,setIndex]=useState(0);
 const selected=productSlides[index];
 function go(offset:number){setIndex(current=>(current+offset+productSlides.length)%productSlides.length);}
 return <aside className="auth-scene" aria-label="Stvoo app previews">
  <div className="auth-product-slider">
   <div dangerouslySetInnerHTML={{__html:selected.scene}}/>
   <div className="auth-product-slider-controls" role="group" aria-label="Choose an app preview">
    <button type="button" aria-label="Previous app" onClick={()=>go(-1)}>‹</button>
    <span aria-live="polite" aria-atomic="true">{selected.name}</span>
    <button type="button" aria-label="Next app" onClick={()=>go(1)}>›</button>
   </div>
  </div>
 </aside>;
}
export function AuthPageCard({children,title,description}:{children:ReactNode;title?:string;description?:ReactNode}){
 const chrome=useContext(Context);
 return <main className="auth-shell"><section className="auth-entry" aria-label="Account access"><div className="auth-entry-top"><BrandLogo branding={chrome}/><span className="auth-context">WORKSPACE ACCESS</span></div><div className="auth-entry-main"><p className="auth-eyebrow">YOUR WORK, ALL IN ONE PLACE</p><h1>{title||'Welcome back.'}</h1><p className="auth-description">{description||'Sign in to your workspace.'}</p>{children}</div><PoweredByFooter className="auth-entry-footer" useLogoMark={Boolean(chrome.scene)}/></section>{chrome.productSlider ? <AuthProductSlider/> : chrome.scene ? <aside className="auth-scene" aria-label="Modular workspace">{chrome.scene}</aside> : <aside className="auth-scene" aria-label="A connected workspace" dangerouslySetInnerHTML={{__html:chrome.product?workspaceAuthProducts[chrome.product].scene:authScene}}/>}</main>;
}
