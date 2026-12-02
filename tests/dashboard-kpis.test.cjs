const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const cache=new Map();
function load(name){
 if(cache.has(name))return cache.get(name);
 const source=fs.readFileSync(path.join(__dirname,"..","lib",name+".ts"),"utf8");
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};cache.set(name,module.exports);
 new Function("require","module","exports",js)(id=>id.startsWith("@/lib/")?load(id.slice(6)):require(id),module,module.exports);
 return module.exports;
}
const {dashboardKpis}=load("dashboard-kpis");
const {dealStatusBadge}=load("deal-status");
for(const [status,flag,label] of [["sent",false,"Sent"],["signed",false,"Signed • Unpaid"],["signed",true,"Payment Under Review"],["payment_under_review",false,"Payment Under Review"],["paid",true,"Paid"],["draft",false,"Draft"]]){
 test("badge "+status+" "+flag,()=>assert.equal(dealStatusBadge(status,flag).label,label));
}
test("empty pipeline",()=>assert.deepEqual(dashboardKpis([]),{activeDeals:[],pipeline:[],signed:0,pending:0}));
test("currency totals, archive exclusion and pending actions",()=>{
 const result=dashboardKpis([{amount:100,currency:"INR",status:"signed"},{amount:200,currency:"INR",status:"paid"},{amount:50,currency:"USD",status:"sent"},{amount:99,currency:"USD",status:"signed",archived_at:"2026-01-01"},{amount:25,currency:"USD",status:"signed",payment_notified_at:"2026-01-01"}]);
 assert.equal(result.pending,3);assert.equal(result.signed,3);assert.equal(result.activeDeals.length,4);
 assert.deepEqual(result.pipeline,[{currency:"INR",amount:300,collected:200,awaiting:100},{currency:"USD",amount:75,collected:0,awaiting:75}]);
});
test("paid notification does not count as pending",()=>assert.equal(dashboardKpis([{amount:1,status:"paid",payment_notified_at:"now"}]).pending,0));
