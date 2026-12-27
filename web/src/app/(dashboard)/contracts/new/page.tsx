'use client';

import { useRouter } from 'next/navigation';
import { ContractUploadForm } from '@/components/ContractUploadForm';
import { Card } from '@/components/ui/primitives';

export default function NewContractPage() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-2xl font-semibold">Upload a contract</h1>
      <Card>
        <ContractUploadForm onDone={(contractId) => router.push(`/contracts/${contractId}`)} />
      </Card>
    </div>
  );
}
