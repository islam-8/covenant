import { Queue } from 'bullmq';
import { env } from '../config/env';

const connection = { url: env.REDIS_URL };

export const queues = {
  documentIngestion: new Queue('document-ingestion', { connection }),
  obligationScan: new Queue('obligation-scan', { connection }),
};

export async function scheduleRepeatableJobs(): Promise<void> {
  await queues.obligationScan.add(
    'daily-scan',
    {},
    {
      repeat: { pattern: '0 7 * * *' }, // 07:00 UTC daily
      jobId: 'obligation-scan-daily',
    },
  );
}
