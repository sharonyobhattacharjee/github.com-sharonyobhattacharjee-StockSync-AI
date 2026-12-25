/**
 * URL helper retained for administrator-generated password reset links.
 * Transactional email delivery is intentionally not part of StockSync authentication.
 */
export function buildAppUrl(pathname: string, request?: Request | null) {
  const configuredBaseUrl =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim();

  const requestOrigin = request ? new URL(request.url).origin : null;
  const baseUrl = configuredBaseUrl || requestOrigin;

  if (!baseUrl) {
    throw new Error('Unable to resolve application URL. Set APP_URL in the environment.');
  }

  return new URL(pathname, baseUrl).toString();
}
