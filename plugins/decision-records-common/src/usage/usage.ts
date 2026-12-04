import { z } from 'zod';

const count = z.number().int().nonnegative();

/**
 * What a source control host has been asked, and what it said about its limits (SCM-ALL-14): counts since the
 * process started, and the latest rate limit the host reported. It never holds a token, a URL or any content.
 * @public
 */
export interface HostUsage {
  host: string;
  requests: number;
  failures: number;
  retries: number;
  rateLimited: number;
  circuitOpen: boolean;
  rateLimit?: { limit: number; remaining: number; resetAt: string };
}

const hostUsageSchema: z.ZodType<HostUsage> = z
  .object({
    host: z.string().min(1).max(253),
    requests: count,
    failures: count,
    retries: count,
    rateLimited: count,
    circuitOpen: z.boolean(),
    rateLimit: z
      .object({
        limit: count,
        remaining: count,
        resetAt: z.string().datetime(),
      })
      .strip()
      .optional(),
  })
  .strip();

/** At most this many hosts are kept (BE-USAGE-1). */
const MAX_HOSTS = 20;

/** Validates what the catalog module sends, dropping every field that is not part of {@link HostUsage}. @public */
export function parseHostUsages(input: unknown): HostUsage[] {
  return z.array(hostUsageSchema).max(MAX_HOSTS).parse(input);
}
