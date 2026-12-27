'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginFormSchema, type LoginFormValues } from '@/lib/schemas';
import { apiClient, ApiError } from '@/lib/apiClient';
import { useAuthStore } from '@/store/useAuthStore';
import { Button, Card, Input } from '@/components/ui/primitives';

export default function LoginPage() {
  const router = useRouter();
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginFormValues>({ resolver: zodResolver(loginFormSchema) });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const { accessToken } = await apiClient.auth.login(values);
      setAccessToken(accessToken);
      router.push('/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong — try again.');
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-xl font-semibold">Sign in to Covenant</h1>
        <p className="mb-6 text-sm text-slate-500">Track every renewal before it sneaks up on you.</p>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Input type="email" placeholder="Work email" error={errors.email?.message} {...register('email')} />
          <Input type="password" placeholder="Password" error={errors.password?.message} {...register('password')} />
          {serverError && <p className="text-sm text-red-600">{serverError}</p>}
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">
          No account? <a href="/register" className="text-brand-600 hover:underline">Create one</a>
        </p>
      </Card>
    </main>
  );
}
