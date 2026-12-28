export type ScanReason =
  | "checked_in"
  | "updated"
  | "already_present"
  | "unknown_card"
  | "no_session"
  | "session_done"
  | "no_access"
  | "invalid"
  | "throttled";

export type ScanState = {
  ok?: boolean;
  reason?: ScanReason;
  uid?: string;
  message?: string;
  studentName?: string;
  studentCode?: string | null;
  quota?: number;
  sessionLabel?: string;
  sessionStartsAt?: string;
  sessionEndsAt?: string;
  presenceDirection?: "IN" | "OUT";
  presenceAt?: string;
  presenceTooSoon?: boolean;
  presenceNotified?: number;
  at?: string;
};
