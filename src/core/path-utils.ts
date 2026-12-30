import path from "node:path";
import { SnapVaultError } from "./errors";
import { isMountedNetworkPath, sanitizeOssPrefix as sanitize, storageKeySegments, validateBucketName as validateBucket, validateOssRegion as validateRegion } from "./storage-paths";
export { isMountedNetworkPath, normalizeSlashes, storageKeySegments, validateVaultRelativePath } from "./storage-paths";

export function pathIsInsideOrEqual(parent: string, candidate: string): boolean {
  const parentResolved = path.resolve(parent);
  const candidateResolved = path.resolve(candidate);
  const relative = path.relative(parentResolved, candidateResolved);
  if (relative === "") return true;
  if (process.platform === "win32") {
    const lowerParent = parentResolved.toLowerCase();
    const lowerCandidate = candidateResolved.toLowerCase();
    const rel = path.relative(lowerParent, lowerCandidate);
    return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
  }
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function assertDisjointVaultAndTarget(vaultPath: string, targetPath: string): void {
  const vault = path.resolve(vaultPath);
  const target = path.resolve(targetPath);
  if (pathIsInsideOrEqual(vault, target) || pathIsInsideOrEqual(target, vault)) {
    throw new SnapVaultError(
      "BAD_TARGET_CONFIG",
      "备份目标不能位于知识库内部，也不能包含知识库。请选择一个独立文件夹。",
    );
  }
}

export function validateBucketName(bucket: string): string {
  return validateBucket(bucket);
}

export function validateOssRegion(region: string): string {
  return validateRegion(region);
}

/** A prefix inside the user's bucket. Empty means the bucket root. */
export function sanitizeOssPrefix(prefix: string | undefined): string {
  return sanitize(prefix);
}
