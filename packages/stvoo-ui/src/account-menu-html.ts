// Server-only native HTML adapter. Keep it separate from account-menu so a
// React/browser consumer never imports react-dom/server into its client bundle.
import {createElement as element} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AccountMenu,AccountProfileLink,AccountLogoutButton} from './account-menu';
export function renderAccountControls({name,initials,profileHref='/profile',logoutAction,logoutFields={}}: {
  name:string; initials:string; profileHref?:string; logoutAction:string; logoutFields?:Record<string,string>;
}) {
  const logout=(menu=false)=>element('form',{method:'post',action:logoutAction},
    ...Object.entries(logoutFields).map(([name,value])=>element('input',{key:name,type:'hidden',name,value})),
    element(AccountLogoutButton,{placement:menu?'menu':'toolbar',type:'submit'}));
  return renderToStaticMarkup(element('div',{className:'ml-auto flex shrink-0 items-center gap-2'},
    element(AccountMenu,{name,initials,children:[element(AccountProfileLink,{key:'profile',href:profileHref}),element('div',{key:'logout'},logout(true))]}),logout()));
}
