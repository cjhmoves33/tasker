type DataDirInput = { isPackaged: boolean; given: string | undefined; userData: string };

export function dataDirFor({ isPackaged, given, userData }: DataDirInput): string {
  return isPackaged ? userData : given || `${userData}-dev`;
}
