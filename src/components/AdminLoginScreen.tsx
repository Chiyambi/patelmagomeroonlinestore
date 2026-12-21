import React, { useState } from 'react';
import { supabase } from '../lib/supabase';

interface AdminLoginScreenProps {
  onLoginSuccess: () => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onLoginSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);
    if (!email || !password) {
      setErrorMsg('Please enter email and password.');
      setIsLoading(false);
      return;
    }

    const { error: signInError, data: signInData } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      setErrorMsg('Invalid administrator email or password.');
    } else {
      console.log('Sign in successful, user ID:', signInData.user?.id);
      
      // Check if user is in admin_users table directly using RPC function
      const { data: isAdmin, error: adminCheckError } = await supabase.rpc('is_admin');
      
      console.log('Admin check result:', isAdmin, 'Error:', adminCheckError);
      
      if (adminCheckError || !isAdmin) {
        await supabase.auth.signOut();
        setErrorMsg(adminCheckError
          ? `Admin profile check failed: ${adminCheckError.message}`
          : 'This Auth account is not linked to an admin profile. Apply the admin profile migration or contact the owner.');
      } else {
        onLoginSuccess();
      }
    }
    setIsLoading(false);
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4 bg-surface-container-lowest">
      <div className="w-full max-w-md bg-surface border border-outline-variant/30 rounded-2xl shadow-xl overflow-hidden p-6 md:p-8">
        <div className="text-center mb-6">
          <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto mb-3">
            <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
          </div>
          <h2 className="text-2xl font-bold text-on-surface">Admin Portal Login</h2>
          <p className="text-xs text-on-surface-variant mt-1">Sign in with authorized administrator credentials</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs font-medium flex items-center gap-2">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{errorMsg}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1.5">Administrator Email</label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface text-sm focus:outline-none focus:border-primary transition-all"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-on-surface mb-1.5">Password</label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">lock</span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface text-sm focus:outline-none focus:border-primary transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-lg">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-on-surface-variant font-medium">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-outline-variant text-primary focus:ring-primary h-4 w-4"
              />
              <span>Remember session</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-primary hover:brightness-110 text-on-primary font-bold py-3 rounded-xl text-sm transition-all shadow-md hover:shadow-lg active:scale-[0.99] flex items-center justify-center gap-2 mt-6 disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <span className="material-symbols-outlined animate-spin text-lg">sync</span>
                <span>Verifying…</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-lg">admin_panel_settings</span>
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
