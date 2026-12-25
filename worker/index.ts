import { prisma } from '../lib/prisma';
import { processWorkerBatch, recoverStaleRunningJobs } from '../lib/worker';

async function main() {
  const once = process.argv.includes('--once');
  if (once) {
    await recoverStaleRunningJobs();
    await processWorkerBatch(10);
    await prisma.$disconnect();
    return;
  }

  for (;;) {
    await recoverStaleRunningJobs();
    const processed = await processWorkerBatch(10);
    if (processed === 0) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
