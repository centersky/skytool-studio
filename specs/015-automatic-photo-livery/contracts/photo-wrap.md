# Photo reconstruction archive

POST application/zip to /api/livery-studio/photo-wrap. The archive contains manifest.json with the name of the active original model and optional prompt, the base YFT with its original high-detail companion if supplied, the original YTD files and reference-1.jpeg through reference-6.jpeg. The client can upload large archives through the existing chunk path.

A successful response is an independently verified ZIP containing the native model pair, dictionaries and photo-wrap-report.json. The report lists provider, accepted camera fits, projected paint and glass, and skipped surfaces. Status 422 reports unsupported data or insufficient alignment, 429 reports the provider quota, and 503 reports missing provider configuration or native tools.
