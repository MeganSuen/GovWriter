const fs=require('node:fs');const vm=require('node:vm');const ts=require('typescript');const path=require('node:path');const crypto=require('node:crypto');
exports.loadTransport=(overrides={})=>{
 const records=new Map();const storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
 const env={window:{sessionStorage:storage},TextEncoder,TextDecoder,URLSearchParams,AbortController,Response,ReadableStream,Date,Number,Set,Error,crypto:crypto.webcrypto,fetch:async()=>{throw Error('no fetch configured')},...overrides};const modules={};
 function load(file){const full=path.resolve(file);if(modules[full])return modules[full];const exports={};modules[full]=exports;
  const context={...env,exports,require:name=>name==='react'?{}:load(path.resolve(path.dirname(full),name+'.ts'))};
  context.fetch=(...args)=>env.fetch(...args);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,context,{filename:file});return exports;
 }
 return {api:load('lib/activity-api.ts'),pending:load('lib/activity-pending.ts'),host:load('lib/host-generation.ts'),composer:load('lib/host-composer-session.ts'),versionDiff:load('lib/host-version-diff.ts'),versionBookmarks:load('lib/host-version-bookmarks.ts'),env,records,storage};
};
