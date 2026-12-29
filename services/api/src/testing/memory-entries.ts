// An in-memory EntryRepository for unit tests, with the rules of the DynamoDB one: a new entry is
// stored and counted only while its project is an active project of the owner and the day's
// dictation time is not used up. entry-repository.integration.test.ts checks the real one.
import type { Entry, Usage } from '@talktally/domain';

import type { EntryRepository } from '../entries/entry-repository';
import { Conflict, QuotaExceeded } from '../errors';
import type { MemoryProjects } from './memory-projects';

export interface MemoryEntries extends EntryRepository {
  /** Every stored entry, oldest first. */
  readonly stored: Entry[];
  /** The usage of each owner and date, keyed `<ownerId>/<date>`. */
  readonly usage: Map<string, Usage>;
}

export const usageId = (ownerId: string, date: string) => `${ownerId}/${date}`;

export function memoryEntries(projects: MemoryProjects): MemoryEntries {
  const stored: Entry[] = [];
  const usage = new Map<string, Usage>();
  return {
    stored,
    usage,
    createUpload({ entry, usageDate, dictationSecondsPerDay }) {
      const project = projects.stored.find(
        ({ ownerId, id }) => ownerId === entry.ownerId && id === entry.projectId,
      );
      if (project?.status !== 'ACTIVE') return Promise.reject(new Conflict());
      const key = usageId(entry.ownerId, usageDate);
      const day = usage.get(key) ?? {
        date: usageDate,
        dictationSeconds: 0,
        entries: 0,
        aiCalls: 0,
      };
      if (day.dictationSeconds >= dictationSecondsPerDay) {
        return Promise.reject(new QuotaExceeded('dictationSecondsPerDay'));
      }
      stored.push(entry);
      usage.set(key, { ...day, entries: day.entries + 1 });
      return Promise.resolve();
    },
  };
}
