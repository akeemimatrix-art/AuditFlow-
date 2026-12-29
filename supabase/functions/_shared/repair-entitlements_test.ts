import {
  canStartRepairBuild,
  settleRepairBuild,
  type RepairSettlementDependencies
} from "./repair-entitlements.ts";

Deno.test("Plus and Pro included repair allowances are considered before credits",()=>{
  const plus=canStartRepairBuild({plan:"plus",active:true,quota:3,used:2,remaining:1},0);
  const pro=canStartRepairBuild({plan:"pro",active:true,quota:15,used:0,remaining:15},0);
  if(!plus.allowed||plus.source!=="plan"||!pro.allowed||pro.source!=="plan")throw new Error("Included repair allowance was not accepted.");
});

Deno.test("Free and exhausted subscriptions require prepaid credits",()=>{
  const free=canStartRepairBuild({plan:"free",active:false,quota:0,used:0,remaining:0},0);
  const exhausted=canStartRepairBuild({plan:"plus",active:true,quota:3,used:3,remaining:0},0);
  const prepaid=canStartRepairBuild({plan:"free",active:false,quota:0,used:0,remaining:0},1);
  if(free.allowed||exhausted.allowed||!prepaid.allowed||prepaid.source!=="credit")throw new Error("Repair access rules are incorrect.");
});

Deno.test("an existing reservation can be retried without a second entitlement",()=>{
  const result=canStartRepairBuild({remaining:0},0,true);
  if(!result.allowed||result.source!=="existing")throw new Error("An idempotent retry was blocked.");
});

Deno.test("successful plan reservation takes precedence over prepaid credits",async()=>{
  let charged=false;
  const result=await settleRepairBuild({
    reservePlan:async()=>({data:true}),
    chargeCredit:async()=>{charged=true;return {data:true};},
    hasPlanReservation:async()=>false,
    hasCreditReservation:async()=>false
  });
  if(!result.ok||result.source!=="plan"||charged)throw new Error("Plan reservation did not take precedence.");
});

Deno.test("exhausted plan quota falls back to one idempotent credit charge",async()=>{
  let charges=0;
  const result=await settleRepairBuild({
    reservePlan:async()=>({data:false}),
    chargeCredit:async()=>{charges++;return {data:true};},
    hasPlanReservation:async()=>false,
    hasCreditReservation:async()=>false
  });
  if(!result.ok||result.source!=="credit"||charges!==1)throw new Error("Prepaid credit fallback did not run.");
});

Deno.test("ambiguous settlement is reconciled against saved reservations",async()=>{
  const result=await settleRepairBuild({
    reservePlan:async()=>({data:false}),
    chargeCredit:async()=>({data:null,error:new Error("network lost after commit")}),
    hasPlanReservation:async()=>false,
    hasCreditReservation:async()=>true
  });
  if(!result.ok||result.source!=="credit"||!result.reused)throw new Error("Committed credit reservation was not reconciled.");
});

Deno.test("an unknown plan reservation fails closed without charging credits",async()=>{
  let chargeCalled=false;
  const result=await settleRepairBuild({
    reservePlan:async()=>({data:null,error:new Error("RPC unavailable")}),
    chargeCredit:async()=>{chargeCalled=true;return {data:true};},
    hasPlanReservation:async()=>false,
    hasCreditReservation:async()=>false
  });
  if(result.ok||result.reason!=="plan_usage_unavailable"||chargeCalled)throw new Error("A plan RPC failure did not fail closed.");
});

Deno.test("a user with no plan allowance or prepaid credits is rejected",async()=>{
  const result=await settleRepairBuild({
    reservePlan:async()=>({data:false}),
    chargeCredit:async()=>({data:false}),
    hasPlanReservation:async()=>false,
    hasCreditReservation:async()=>false
  });
  if(result.ok||result.reason!=="no_credits")throw new Error("No-credit repair was accepted.");
});


import { getActivePaidPlan } from "./repair-entitlements.ts";

Deno.test("paid plan upload access requires a present valid future expiry",()=>{
  const now=Date.parse("2026-12-30T00:00:00.000Z");
  const future="2027-01-30T00:00:00.000Z";
  const past="2026-12-29T23:59:59.000Z";
  if(getActivePaidPlan("plus",future,now)!=="plus")throw new Error("Valid Plus subscription was not active.");
  if(getActivePaidPlan("pro",future,now)!=="pro")throw new Error("Valid Pro subscription was not active.");
  for(const [plan,expiry] of [
    ["plus",null],["pro",undefined],["plus",""],["pro","not-a-date"],["plus",past],["pro",now]
  ] as const){
    if(getActivePaidPlan(plan,expiry,now)!=="free")throw new Error("Missing, invalid or expired plan was treated as active.");
  }
  if(getActivePaidPlan("free",future,now)!=="free")throw new Error("Free plan was escalated.");
});
