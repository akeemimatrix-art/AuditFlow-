export type NotificationMetadata = Record<string, unknown> | null | undefined;

export function getNotificationPreferences(metadata: NotificationMetadata) {
  return {
    emailReports: metadata?.email_reports !== false,
    weeklyReports: metadata?.weekly_reports === true
  };
}

export function shouldSendReportReadyEmail(metadata: NotificationMetadata): boolean {
  return getNotificationPreferences(metadata).emailReports;
}


export function isValidReportNotificationToken(expected: string, provided: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return difference === 0;
}
