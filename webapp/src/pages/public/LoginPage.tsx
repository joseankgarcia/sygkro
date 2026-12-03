import React, { useState } from 'react';
import { Boxes, ArrowRight } from 'lucide-react';
import { useInventoryStore } from '@/lib/store/inventoryStore';
import { getSupabaseClient, supabaseConfigurationError } from '@/lib/supabase/client';
import { getHomeDestination } from '@/lib/supabase/homeNavigation';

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
      onNavigate('/');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-page flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-primary-soft selection:bg-selection selection:text-on-selection">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <button
          onClick={async () => {
            const destination = await getHomeDestination();
            if (destination) onNavigate(destination);
          }}
          className="inline-flex items-center gap-2.5 mx-auto text-center cursor-pointer group mb-2"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-fill/10 border border-accent-border/30 flex items-center justify-center text-accent group-hover:bg-accent-fill/20 transition">
            <Boxes className="w-6 h-6" />
          </div>
          <span className="text-xl font-bold text-primary tracking-tight">Sygkro</span>
        </button>
        <h2 className="text-lg sm:text-xl font-semibold text-secondary-strong">
          Sign In to {organization.name}
        </h2>
        <p className="text-xs text-muted mt-1">
          Access multi-location inventory, barcode processing & movements ledger
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-card border border-border p-6 sm:p-8 rounded-2xl shadow-2xl space-y-6">
          {/* Standard Login Form */}
          <form onSubmit={handleCustomLogin} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-secondary mb-1">Corporate Email</label>
              <input
                type="email"
                autoComplete="username"
                required
                placeholder="operator@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
              />
            </div>

            <div>
              <label className="block font-medium text-secondary mb-1">Password</label>
              <input
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg bg-control-inset border border-border px-3 py-2 text-on-control placeholder-muted-subtle focus:outline-hidden focus:border-focus"
              />
            </div>

            {error && (
              <p className="text-[11px] text-danger">{error}</p>
            )}

            <button
              type="submit"
              disabled={isSigningIn}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-accent-action hover:bg-accent-action-hover text-on-accent font-semibold transition cursor-pointer shadow-sm mt-2"
            >
              <span>{isSigningIn ? 'Signing in...' : 'Sign In to Organization'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Supabase connection indicator */}
          <div className="pt-2 border-t border-border text-[11px] text-muted flex items-center justify-between">
            <span>Supabase RLS Authentication</span>
            <span className="font-mono text-accent">
              {isSupabaseActive ? 'Configured' : 'Configuration required'}
            </span>
          </div>
        </div>

        <div className="mt-4 text-center">
          <button
            onClick={() => onNavigate('/legal')}
            className="text-xs text-muted hover:text-primary transition"
          >
            Privacy / Terms / Legal
          </button>
        </div>
      </div>
    </div>
  );
};
