'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordField({ create }: { create: boolean }) {
  const [visible, setVisible] = useState(false);
  return <div className="welcome-field">
    <label htmlFor="kepler-password">{create ? 'Choose a password' : 'KEPLER password'}</label>
    <div className="welcome-password">
      <input id="kepler-password" name="password" type={visible ? 'text' : 'password'}
        autoComplete={create ? 'new-password' : 'current-password'} minLength={12} maxLength={128}
        required aria-describedby={create ? 'password-help' : undefined}/>
      <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}
        onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
    </div>
    {create && <small id="password-help">Use at least 12 characters.</small>}
  </div>;
}
