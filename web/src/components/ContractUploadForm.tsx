'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { contractFormSchema, type ContractFormValues } from '@/lib/schemas';
import { apiClient, uploadFileToPresignedUrl } from '@/lib/apiClient';
import { Button, Input } from '@/components/ui/primitives';

type Stage = 'idle' | 'creating' | 'uploading' | 'confirming';

export function ContractUploadForm({ onDone }: { onDone: (contractId: string) => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState<string | null>(null);

  const { register, handleSubmit, formState: { errors } } = useForm<ContractFormValues>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: { contractType: 'VENDOR', currency: 'USD' },
  });

  const onSubmit = async (values: ContractFormValues) => {
    setError(null);
    try {
      setStage('creating');
      const payload = { ...values, effectiveDate: values.effectiveDate || undefined, termEndDate: values.termEndDate || undefined, currency: values.currency || 'USD' };
      const contract = await apiClient.contracts.create(payload);

      if (file) {
        setStage('uploading');
        const { documentId, uploadUrl } = await apiClient.contracts.requestUploadUrl(contract.id, {
          filename: file.name,
          contentType: file.type || 'application/pdf',
          sizeBytes: file.size,
        });
        await uploadFileToPresignedUrl(uploadUrl, file);
        setStage('confirming');
        await apiClient.contracts.confirmUpload(documentId);
      }

      queryClient.invalidateQueries({ queryKey: ['contracts'] });
      onDone(contract.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed — try again.');
      setStage('idle');
    }
  };

  const stageLabel: Record<Stage, string> = { idle: 'Save contract', creating: 'Creating record…', uploading: 'Uploading document…', confirming: 'Queuing analysis…' };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <Input placeholder="Contract title" error={errors.title?.message} {...register('title')} />
      <Input placeholder="Counterparty name" error={errors.counterpartyName?.message} {...register('counterpartyName')} />

      <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" {...register('contractType')}>
        <option value="VENDOR">Vendor contract (we pay them)</option>
        <option value="CUSTOMER">Customer contract (they pay us)</option>
      </select>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm text-slate-600">Effective date<Input type="date" {...register('effectiveDate')} /></label>
        <label className="flex flex-col gap-1 text-sm text-slate-600">Term end date<Input type="date" {...register('termEndDate')} /></label>
      </div>

      <label className="flex flex-col gap-1 text-sm text-slate-600">
        Notice period (days before term end)
        <Input type="number" min={0} placeholder="30" {...register('noticePeriodDays')} />
      </label>

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" {...register('autoRenews')} />
        This contract auto-renews unless cancelled
      </label>

      <div>
        <label className="mb-1 block text-sm text-slate-600">Contract document (PDF, optional but recommended)</label>
        <input
          type="file"
          accept="application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-500 file:mr-4 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100"
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <Button type="submit" disabled={stage !== 'idle'}>{stageLabel[stage]}</Button>
    </form>
  );
}
