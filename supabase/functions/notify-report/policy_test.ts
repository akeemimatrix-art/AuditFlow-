import { getNotificationPreferences, shouldSendReportReadyEmail } from "./policy.ts";

Deno.test("report-ready email defaults to enabled unless the user opts out",()=>{
  if(!shouldSendReportReadyEmail(null)||!shouldSendReportReadyEmail({}))throw new Error("Default email preference should be enabled.");
  if(shouldSendReportReadyEmail({email_reports:false}))throw new Error("Explicit email opt-out was ignored.");
  if(!shouldSendReportReadyEmail({email_reports:true}))throw new Error("Explicit email opt-in was ignored.");
});
Deno.test("weekly summary preference is independent of report-ready emails",()=>{
  const prefs=getNotificationPreferences({email_reports:false,weekly_reports:true});
  if(prefs.emailReports!==false||prefs.weeklyReports!==true)throw new Error("Notification preferences are not independent.");
});
