import React, { useState } from 'react';
import { Boxes, ArrowRight } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { getSupabaseClient, supabaseConfigurationError } from '@/lib/supabase/client';

interface LoginPageProps {
  onNavigate: (route: string) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate }) => {
  const { organization, isSupabaseActive } = useInventoryStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [isSigningIn, setIsSigningIn] = useState(false);

  const handleCustomLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(supabaseConfigurationError);
      return;
    }
    setIsSigningIn(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) throw authError;
      if (!data.session) throw new Error('Sign-in did not return an authenticated session.');
      onNavigate('/dashboard');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col justify-center bg-page px-4 py-8 text-primary-soft selection:bg-selection selection:text-on-selection sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-md text-center">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="group mx-auto mb-4 inline-flex items-center gap-2.5 rounded-md text-center cursor-pointer"
        >
          <div className="grid size-9 place-items-center rounded-md border border-accent-border-muted bg-accent-surface text-accent-muted transition-colors group-hover:border-accent-border">
            <Boxes aria-hidden="true" className="size-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-primary">Sygkro</span>
        </button>
        <h1 className="app-page-title wrap-anywhere">
          Sign In to {organization.name}
        </h1>
        <p className="app-page-description">
          Access multi-location inventory, barcode processing & movements ledger
        </p>
      </div>

      <div className="mx-auto mt-6 w-full max-w-md">
        <div className="app-panel space-y-5 p-4 sm:p-6">
          {/* Standard Login Form */}
          <form onSubmit={handleCustomLogin} className="space-y-4 text-sm">
            <div>
              <label htmlFor="login-email" className="mb-1 block font-medium text-secondary">Corporate Email</label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                placeholder="operator@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="app-field w-full"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1 block font-medium text-secondary">Password</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="app-field w-full"
              />
            </div>

            {error && (
              <p role="alert" className="wrap-anywhere text-sm text-danger">{error}</p>
            )}

            <button
              type="submit"
              disabled={isSigningIn}
              className="app-button-primary min-h-11 w-full"
            >
              <span>{isSigningIn ? 'Signing in...' : 'Sign In to Organization'}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </button>
          </form>

          {/* Supabase connection indicator */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border pt-3 text-xs text-muted">
            <span>Supabase RLS Authentication</span>
            <span className="font-mono text-connection-status">
              {isSupabaseActive ? 'Configured' : 'Configuration required'}
            </span>
          </div>
        </div>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => onNavigate('/legal')}
            className="inline-flex min-h-9 items-center rounded-sm text-sm text-muted transition-colors hover:text-primary hover:underline"
          >
            Privacy / Terms / Legal
          </button>
        </div>
      </div>
    </main>
  );
};
