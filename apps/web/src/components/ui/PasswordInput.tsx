import * as React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, InputProps } from './Input';
import { cn } from '../../lib/utils';

export interface PasswordInputProps extends InputProps {
  leftIcon?: React.ReactNode;
}

const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, leftIcon, ...props }: PasswordInputProps, ref) => {
    const [showPassword, setShowPassword] = React.useState(false);

    const togglePasswordVisibility = () => {
      setShowPassword((prev) => !prev);
    };

    return (
      <div className="relative">
        {leftIcon && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-secondary"
          >
            {leftIcon}
          </div>
        )}
        <Input
          type={showPassword ? 'text' : 'password'}
          className={cn(leftIcon ? 'pl-10 pr-10' : 'pr-10', className)}
          ref={ref}
          {...props}
        />
        <button
          type="button"
          onClick={togglePasswordVisibility}
          className="absolute inset-y-0 right-0 z-10 flex items-center pr-3 text-text-secondary transition-colors hover:text-text-primary focus:outline-none"
          tabIndex={-1}
        >
          {showPassword ? (
            <EyeOff size={18} aria-hidden="true" />
          ) : (
            <Eye size={18} aria-hidden="true" />
          )}
          <span className="sr-only">
            {showPassword ? 'Hide password' : 'Show password'}
          </span>
        </button>
      </div>
    );
  }
);
PasswordInput.displayName = 'PasswordInput';

export { PasswordInput };
