export type PonUploadSlot = "fpp_bank" | "fpv_bank" | "ksher" | "kpsr";
export type PonTicketSlot = "village_tickets" | "pizza_tickets";
export type PonSlotId = PonUploadSlot | PonTicketSlot;

export interface PonTicketFileStatus {
  fileName: string;
  ponFileName: string;
  existsInSource: boolean;
  existsInPon: boolean;
  needsRename?: boolean;
  sourceSize?: number;
  ponSize?: number;
}

export interface PonSlotStatus {
  id: PonSlotId;
  label: string;
  description: string;
  kind: "upload" | "sync";
  ready: boolean;
  filesInPon: string[];
  targetFileName?: string;
  needsRename?: boolean;
  passwordProtected?: boolean;
  expectedPattern?: string;
  sourceSyncFileName?: string;
  sourceSyncExists?: boolean;
  ticketFiles?: PonTicketFileStatus[];
}

export interface PonMonthStatus {
  year: number;
  month: number;
  period: string;
  ponFolderName: string;
  ponPeriodFolder: string;
  driveMounted: boolean;
  folderExists: boolean;
  completedCount: number;
  totalCount: number;
  allReady: boolean;
  hasLegacyNames: boolean;
  slots: PonSlotStatus[];
  otherFilesInPon: string[];
}
