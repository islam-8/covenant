import { EventEmitter } from 'node:events';

export type DomainEvent =
  | { type: 'ContractIngested'; orgId: string; contractId: string; documentId: string }
  | { type: 'IngestionFailed'; orgId: string; contractId: string; documentId: string; reason: string }
  | { type: 'ObligationApproaching'; orgId: string; contractId: string; obligationId: string; thresholdDays: number }
  | { type: 'SubscriptionChanged'; orgId: string };

/**
 * In-process pub/sub used purely to decouple steps WITHIN a single process
 * (the worker). This is deliberately not durable and not cross-process —
 * for that, see BullMQ (queues/queues.ts) and Redis Pub/Sub
 * (routes/websocket.routes.ts). Using the right-weight tool for each job
 * keeps all three simple.
 */
class DomainEventBus extends EventEmitter {
  publish(event: DomainEvent): void {
    this.emit(event.type, event);
  }

  subscribe<T extends DomainEvent['type']>(
    type: T,
    handler: (event: Extract<DomainEvent, { type: T }>) => void | Promise<void>,
  ): void {
    this.on(type, (event) => {
      Promise.resolve(handler(event)).catch((err) => {
        // eslint-disable-next-line no-console
        console.error(`domain event handler for ${type} failed`, err);
      });
    });
  }
}

export const domainEvents = new DomainEventBus();
domainEvents.setMaxListeners(50);
