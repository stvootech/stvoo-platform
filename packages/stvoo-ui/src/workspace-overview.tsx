import type { ReactNode } from 'react';
import { cn } from './cn';

export type WorkspaceSpotlightProps = {
  eyebrow: string;
  icon?: ReactNode;
  title: string;
  description: string;
  badges?: ReactNode;
  action?: ReactNode;
  hint?: string;
};

/** Branded focus surface, sharing the account-access scene's colour identity. */
export function WorkspaceSpotlight({ eyebrow, icon, title, description, badges, action, hint }: WorkspaceSpotlightProps) {
  return <div className="workspace-spotlight">
    <div className="workspace-spotlight-content">
      <div className="workspace-spotlight-eyebrow">{icon}<span>{eyebrow}</span></div>
      <h2 className="workspace-spotlight-title">{title}</h2>
      <p className="workspace-spotlight-description">{description}</p>
      {badges && <div className="workspace-spotlight-badges">{badges}</div>}
      {(action || hint) && <div className="workspace-spotlight-footer">{action && <div className="workspace-spotlight-action">{action}</div>}{hint && <p>{hint}</p>}</div>}
    </div>
    <span className="workspace-spotlight-orbit" aria-hidden="true" />
  </div>;
}

export type WorkspacePulseItem = { id: string; label: string; count: number; icon: ReactNode; tone: 'danger' | 'warning' | 'brand'; selected?: boolean; onSelect: () => void };

export function WorkspacePulse({ title, description, items }: { title: string; description: string; items: WorkspacePulseItem[] }) {
  return <div className="workspace-pulse">
    <div className="workspace-pulse-heading"><span className="workspace-pulse-dot" aria-hidden="true" /><h2>{title}</h2></div>
    <p className="workspace-pulse-description">{description}</p>
    <div className="workspace-pulse-items">{items.map(item => <button key={item.id} type="button" onClick={item.onSelect} aria-pressed={item.selected ?? false} className={cn('workspace-pulse-item', `workspace-pulse-${item.tone}`, item.selected && 'is-selected')}>
      <span className="workspace-pulse-icon">{item.icon}</span><span className="workspace-pulse-label">{item.label}</span><span className="workspace-pulse-count">{item.count.toLocaleString()}</span><span className="workspace-pulse-arrow" aria-hidden="true">↗</span>
    </button>)}</div>
  </div>;
}
