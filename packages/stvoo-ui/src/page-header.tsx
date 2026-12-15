import type { ReactNode } from 'react';
import { pageHeaderUI as ui } from './classes';
export function PageHeader({eyebrow,title,mobileTitle,description,actions}: {
  eyebrow?: string; title: string; mobileTitle?: string; description: string; actions?: ReactNode;
}) {
  return <div className={ui.root}>
    <div>
      {eyebrow && <p className={ui.eyebrow}>{eyebrow}</p>}
      <h1 className={ui.title}>{mobileTitle ? <><span className="sm:hidden">{mobileTitle}</span><span className="hidden sm:inline">{title}</span></> : title}</h1>
      <p className={ui.description}>{description}</p>
    </div>
    {actions && <div className={ui.actions}>{actions}</div>}
  </div>;
}
