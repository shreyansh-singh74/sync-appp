import { prisma } from "../lib/prisma";

export async function cleanupOldSyncData(daysToKeep = 2) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysToKeep);

  await prisma.syncShow.deleteMany({
    where: {
      createdAt: {
        lt: cutoff,
      },
    },
  });

  await prisma.jobRun.deleteMany({
    where: {
      startedAt: {
        lt: cutoff,
      },
    },
  });
}

