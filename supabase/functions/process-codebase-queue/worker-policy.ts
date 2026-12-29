export function timingSafeEqual(expected:string,supplied:string):boolean{
  if(!expected||!supplied||expected.length!==supplied.length)return false;
  let difference=0;
  for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^supplied.charCodeAt(i);
  return difference===0;
}


export const CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS = 2 * 60 * 1000;

export function shouldCleanupCodebaseObject(
  status: unknown,
  objectPath: unknown,
  processedAt: unknown,
  now = Date.now()
): boolean {
  if (status !== "complete" && status !== "failed") return false;
  if (typeof objectPath !== "string" || !objectPath.trim()) return false;
  if (typeof processedAt !== "string" || !processedAt.trim()) return false;
  const processed = Date.parse(processedAt);
  return Number.isFinite(processed) &&
    processed <= now &&
    now - processed >= CODEBASE_OBJECT_CLEANUP_MIN_AGE_MS;
}
