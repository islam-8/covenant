import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';
import type { ObligationEvent } from '@/lib/schemas';

export function useContracts(params: { status?: string; q?: string } = {}) {
  return useQuery({ queryKey: ['contracts', params], queryFn: () => apiClient.contracts.list(params) });
}

export function useContract(id: string) {
  return useQuery({ queryKey: ['contracts', id], queryFn: () => apiClient.contracts.get(id), enabled: Boolean(id) });
}

export function useObligations() {
  return useQuery({ queryKey: ['obligations'], queryFn: () => apiClient.obligations.list() });
}

/** Optimistic mutation: dismissing/actioning an obligation updates the
 * local cache immediately — the card reflects the new status right away
 * — and rolls back automatically if the server call fails. */
export function useUpdateObligationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiClient.obligations.updateStatus(id, status),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['obligations'] });
      const previous = queryClient.getQueryData<ObligationEvent[]>(['obligations']);
      queryClient.setQueryData<ObligationEvent[]>(['obligations'], (old) =>
        old?.map((o) => (o.id === id ? { ...o, status: status as ObligationEvent['status'] } : o)),
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(['obligations'], context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['obligations'] }),
  });
}
