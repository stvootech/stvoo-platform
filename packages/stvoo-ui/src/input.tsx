import type {InputHTMLAttributes} from 'react';
import {cn} from './cn';
import {inputClassName} from './classes';

// Date/calendar behavior belongs to the consuming app; this is the native primitive.
export function Input({className,type,...props}:InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputClassName,className)} type={type} {...props} />;
}
