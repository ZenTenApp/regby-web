/** Resolves after `ms`, for polling loops. */
export const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
