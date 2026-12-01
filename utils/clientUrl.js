// Frontend address(es) from CLIENT_URL (comma-separated, no trailing slash).
// Used for CORS and for links in emails.
const allowedOrigins = () =>
  (process.env.CLIENT_URL || '')
    .split(',')
    .map((url) => url.trim().replace(/\/$/, ''))
    .filter(Boolean);

// The frontend the request came from, but only if it's one of ours.
// Never trust the Origin header blindly: an attacker could point email links to their own site.
const frontendUrl = (req) => {
  const origins = allowedOrigins();
  return origins.includes(req.headers.origin) ? req.headers.origin : origins[0];
};

module.exports = { allowedOrigins, frontendUrl };
