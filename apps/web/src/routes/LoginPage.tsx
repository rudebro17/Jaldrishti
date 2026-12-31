import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, ErrorState } from '../components/kit/index.js';
import { getFirebaseServices, signInEmailPassword } from '../lib/firebase/index.js';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const services = getFirebaseServices();
    if (!services) {
      setError(
        'Firebase is not configured. Copy apps/web/.env.example to .env.local and fill in your project keys.',
      );
      return;
    }

    setLoading(true);
    try {
      await signInEmailPassword(services.auth, email.trim(), password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 py-6">
      <Card
        title="Sign in to JalDrishti"
        subtitle="Use your assigned viewer, operator, or admin account. Anonymous writes are disabled."
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {error && <ErrorState title="Sign-in error" message={error} />}

          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-primary)]">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-primary)]">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </label>

          <Button type="submit" variant="primary" loading={loading}>
            Sign in
          </Button>
        </form>
      </Card>
    </div>
  );
};
