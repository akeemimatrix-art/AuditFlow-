import {
  getUtcWeekStart,
  isValidWeeklySummaryCronRequest,
  shouldReceiveWeeklySummary,
  summarizeWeeklyAuditActivity
} from "./policy.ts";

Deno.test("weekly summary is opt-in only",()=>{
  if(shouldReceiveWeeklySummary(null)||shouldReceiveWeeklySummary({})||shouldReceiveWeeklySummary({weekly_reports:false})) {
    throw new Error("A user without an explicit opt-in was included.");
  }
  if(!shouldReceiveWeeklySummary({weekly_reports:true}))throw new Error("An opted-in user was excluded.");
});
Deno.test("weekly summary week starts on Monday UTC",()=>{
  if(getUtcWeekStart(new Date("2026-12-29T12:00:00.000Z"))!=="2026-12-28")throw new Error("Tuesday did not resolve to the preceding Monday.");
  if(getUtcWeekStart(new Date("2027-01-03T23:59:00.000Z"))!=="2026-12-28")throw new Error("Sunday week start is incorrect.");
  if(getUtcWeekStart(new Date("2027-01-04T00:00:00.000Z"))!=="2027-01-04")throw new Error("Monday did not start a new week.");
});
Deno.test("weekly summary cron secret comparison rejects wrong or empty tokens",()=>{
  if(!isValidWeeklySummaryCronRequest("a".repeat(72),"a".repeat(72)))throw new Error("Matching secret rejected.");
  if(isValidWeeklySummaryCronRequest("a".repeat(72),"b".repeat(72)))throw new Error("Wrong secret accepted.");
  if(isValidWeeklySummaryCronRequest("",""))throw new Error("Empty secret accepted.");
});
Deno.test("weekly activity summary counts audit states",()=>{
  const result=summarizeWeeklyAuditActivity([
    {status:"complete"},{status:"complete"},{status:"failed"},
    {status:"preview_ready"},{status:"running"}
  ]);
  if(result.total!==5||result.completed!==2||result.failed!==1||result.previewsReady!==1||result.inProgress!==1) {
    throw new Error("Weekly activity summary counts are incorrect: "+JSON.stringify(result));
  }
});
