import React, { useState, useEffect } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './Select';
import { Input } from './Input';
import { cn } from '../../lib/utils';
import PerfectScrollbar from 'react-perfect-scrollbar';
import 'react-perfect-scrollbar/dist/css/styles.css';

export interface PhoneInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: boolean;
  className?: string;
  placeholder?: string;
  required?: boolean;
  'aria-invalid'?: boolean;
}

const COUNTRY_CODES = [
  { code: '+44', label: 'UK (+44)' },
  { code: '+1', label: 'US/CA (+1)' },
  { code: '+61', label: 'AU (+61)' },
  { code: '+49', label: 'DE (+49)' },
  { code: '+33', label: 'FR (+33)' },
  { code: '+91', label: 'IN (+91)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'SG (+65)' },
  { code: '+353', label: 'IE (+353)' },
  { code: '+64', label: 'NZ (+64)' },
  { code: '+27', label: 'ZA (+27)' },
  { code: '+41', label: 'CH (+41)' },
  { code: '+81', label: 'JP (+81)' },
  { code: '+86', label: 'CN (+86)' },
  { code: '+31', label: 'NL (+31)' },
  { code: '+46', label: 'SE (+46)' },
  { code: '+47', label: 'NO (+47)' },
];

export function PhoneInput({
  value,
  onChange,
  error,
  className,
  placeholder = '7700 900000',
  required,
  'aria-invalid': ariaInvalid,
}: PhoneInputProps) {
  // Parse initial value to separate country code and phone number
  const [countryCode, setCountryCode] = useState<string>('+44');
  const [localNumber, setLocalNumber] = useState<string>('');

  useEffect(() => {
    if (!value) {
      // Don't overwrite if the user is actively typing and making it empty
      return;
    }
    const matched = COUNTRY_CODES.find((c) => value.startsWith(c.code));
    if (matched) {
      setCountryCode(matched.code);
      setLocalNumber(value.slice(matched.code.length).trim());
    } else if (value.startsWith('+')) {
      // Unrecognized country code but has a plus, just let the user edit the raw value in the number field
      setLocalNumber(value);
    } else if (value && !localNumber) {
      // Just a local number passed in
      setLocalNumber(value);
    }
  }, [value]);

  const handleCountryChange = (newCode: string) => {
    setCountryCode(newCode);
    if (localNumber) {
      onChange(`${newCode} ${localNumber}`);
    } else {
      onChange(`${newCode} `);
    }
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Only allow digits, spaces, hyphens, parentheses, and plus sign
    const newNumber = e.target.value.replace(/[^\d\s\-()+]/g, '');
    
    setLocalNumber(newNumber);
    if (newNumber.startsWith('+')) {
      // user pasted a full number with country code, try to parse it
      const matched = COUNTRY_CODES.find((c) => newNumber.startsWith(c.code));
      if (matched) {
         setCountryCode(matched.code);
         const remainder = newNumber.slice(matched.code.length).trim();
         setLocalNumber(remainder);
         onChange(`${matched.code} ${remainder}`);
         return;
      }
      onChange(newNumber);
    } else {
      onChange(`${countryCode} ${newNumber}`);
    }
  };

  return (
    <div className={cn("flex w-full gap-2", className)}>
      <div className="w-[120px] shrink-0">
        <Select value={countryCode} onValueChange={handleCountryChange}>
          <SelectTrigger className={error ? 'border-danger focus:ring-danger/20' : ''}>
            <SelectValue placeholder="Code" />
          </SelectTrigger>
          <SelectContent>
            <PerfectScrollbar className="max-h-[220px] w-full hide-scrollbar overflow-hidden">
              {COUNTRY_CODES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.label}
                </SelectItem>
              ))}
            </PerfectScrollbar>
          </SelectContent>
        </Select>
      </div>
      <div className="flex-1">
        <Input
          type="tel"
          value={localNumber}
          onChange={handleNumberChange}
          placeholder={placeholder}
          required={required}
          aria-invalid={ariaInvalid}
          error={error}
        />
      </div>
    </div>
  );
}
