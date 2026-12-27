import path from 'node:path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { env } from '../config/env';
import { logger } from '../config/logger';

const PROTO_PATH = path.join(__dirname, '../../proto/embedding.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const proto = grpc.loadPackageDefinition(packageDefinition) as any;

const client = new proto.covenant.embedding.v1.EmbeddingService(
  env.EMBEDDING_SERVICE_URL,
  grpc.credentials.createInsecure(),
  { 'grpc.max_receive_message_length': 16 * 1024 * 1024 },
);

interface EmbedResponse {
  vector: number[];
  model_version: string;
  dimensions: number;
}

function callUnary<TReq, TRes>(method: string, request: TReq, deadlineMs = 10000): Promise<TRes> {
  return new Promise((resolve, reject) => {
    const deadline = new Date(Date.now() + deadlineMs);
    client[method](request, { deadline }, (err: grpc.ServiceError | null, response: TRes) => {
      if (err) return reject(err);
      resolve(response);
    });
  });
}

export const embeddingClient = {
  async embed(text: string): Promise<number[]> {
    const res = await callUnary<{ text: string }, EmbedResponse>('GenerateEmbedding', { text });
    return res.vector;
  },

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await callUnary<{ texts: string[] }, { embeddings: EmbedResponse[] }>('GenerateEmbeddingBatch', { texts }, 30000);
    return res.embeddings.map((e) => e.vector);
  },

  async healthCheck(): Promise<boolean> {
    try {
      const res = await callUnary<{}, { healthy: boolean }>('HealthCheck', {}, 3000);
      return res.healthy;
    } catch (err) {
      logger.warn({ err }, 'embedding-service health check failed');
      return false;
    }
  },
};
