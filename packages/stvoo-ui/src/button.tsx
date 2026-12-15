import type { ButtonHTMLAttributes } from 'react';
import { buttonClassName, type ButtonVariant, type ButtonSize } from './classes';

export type ButtonProps=ButtonHTMLAttributes<HTMLButtonElement> & {variant?:ButtonVariant;size?:ButtonSize};
export function Button({className,variant='primary',size='md',...props}:ButtonProps) {
  return <button className={buttonClassName({className,variant,size})} {...props} />;
}
