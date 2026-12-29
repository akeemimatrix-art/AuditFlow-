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
