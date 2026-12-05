# Validation guide

1. npm ci; run scripts/setup-asset-export.ps1 through PowerShell ExecutionPolicy Bypass.
2. npm run lint; npm test; npm run test:api.
3. npm run dev; import actual base/hi YFT, original YTD and available carcols/carvariations/
   vehicles META. Open Emergency Lights; inspect source and missing-file messages.
4. Pick/list-select two lights; apply Blue; reset and compare. Try an unsupported candidate.
5. Export; independently reopen and compare approved ranges, alpha and unrelated payloads.
6. npm run verify:emergency-lights -- <actual.yft> [actual_hi.yft] [actual.ytd];
   npm run verify:layout. Record actual fixtures and browser checks in validation.md.

Offline checks do not certify OpenIV/CodeWalker GUI or FiveM runtime.
