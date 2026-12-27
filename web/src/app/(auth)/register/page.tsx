'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerFormSchema, type RegisterFormValues } from '@/lib/schemas';
import { apiClient, ApiError } from '@/lib/apiClient';
import { useAuthStore } from '@/store/useAuthStore';
import { Button, Card, Input } from '@/components/ui/primitives';

export default function RegisterPage() {
  const router = useRouter();
  const setAccessToken = useAuthStore((s) => s.setAccessToken);
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterFormValues>({ resolver: zodResolver(registerFormSchema) });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      const { accessToken } = await apiClient.auth.register(values);
      setAccessToken(accessToken);
      router.push('/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong — try again.');
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-xl font-semibold">Create your organization</h1>
        <p className="mb-6 text-sm text-slate-500">You&apos;ll be the first OWNER — invite your team once you&apos;re in.</p>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <Input placeholder="Organization name" error={errors.orgName?.message} {...register('orgName')} />
          <Input placeholder="Your full name" error={errors.fullName?.message} {...register('fullName')} />
          <Input type="email" placeholder="Work email" error={errors.email?.message} {...register('email')} />
          <Input type="password" placeholder="Password (10+ characters)" error={errors.password?.message} {...register('password')} />
          {serverError && <p className="text-sm text-red-600">{serverError}</p>}
          <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create organization'}</Button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">
          Already have an account? <a href="/login" className="text-brand-600 hover:underline">Sign in</a>
        </p>
      </Card>
    </main>
  );
}
