# API contracts
GET /api/credits/status; GET /api/auth/login and /callback; POST /api/auth/logout. HttpOnly SameSite=Lax sessions, exact Origin check on mutations.
Authenticated /api/credits: GET /wallet, /packages, /history?before=id, /orders; POST /quotes {feature,inputHash}; POST /checkout {packageId}, Idempotency-Key.
Operation requests require X-Studio-Quote and Idempotency-Key; exact bytes match quote SHA-256. Server resolves feature from actual route/action. Price never from client. Saved successful response replay; key misuse 409; funds 402; authentication 401/403; stale quote 409; infrastructure 503.
Admin GET /admin; PUT /admin/prices/:key {cost,version}; PUT /admin/packages/:id {name,credits,amount,currency,active,version}; POST /admin/refunds {orderId,amount,reason}, Idempotency-Key. Audit all writes. POST /stripe/webhook uses raw signed body before JSON parsing; failures retry with 500. No client capture/payment-confirm endpoint.
Offline render 202 retains reservation, binds user/job; validated completion captures, failure/cancel releases. Check owner on status/cancel/image/report and fence expired workers.
