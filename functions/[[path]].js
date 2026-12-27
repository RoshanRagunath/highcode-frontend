// Answers 404 for the paths listed in site/_routes.json that are not /api/*.
//
// Until 2026-12-27 the whole repo was served on highcode.nl. Pages kept copies of some of those files
// in its asset cache after they were removed, and neither a zone purge nor a new deployment cleared
// them. Requests for those paths now come here first, so the copies are never served.
// /api/contact has its own file and does not reach this one.
export function onRequest() {
  return new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
