/**
 * Change the ?query of the page you're already on (tabs, filters, one-off params).
 *
 * Use this instead of router.replace: in a production build, router.replace to
 * the same page does nothing if the page was first opened with a ?query.
 * Next.js picks up replaceState, so useSearchParams updates as usual.
 */
export function replaceQuery(url: string) {
  window.history.replaceState(null, "", url);
}
