/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'a.storyblok.com' },
    ],
  },
  async redirects() {
    return [
      // The About page moved from /services to /about.
      { source: '/services', destination: '/about', permanent: true },
      // The EFM case study lives at the clean slug; redirect the older URL.
      { source: '/work/embassy-of-the-free-mind-case-study', destination: '/work/embassy-of-the-free-mind', permanent: true },
      // Biophilia Matters moved from Work to the personal Projects list.
      { source: '/work/biophilia-matters-design-and-creative-strategy', destination: '/projects/biophilia-matters', permanent: true },
    ];
  },
  async headers() {
    return [
      // Spore Meter's offline service worker controls the page at /lab/spore-meter (no trailing slash),
      // which sits just above the worker's own folder, so the browser needs explicit permission.
      { source: '/lab/spore-meter/sw.js', headers: [{ key: 'Service-Worker-Allowed', value: '/lab/spore-meter' }, { key: 'Cache-Control', value: 'no-cache' }] },
      // What's Cookin': its page images and instrument recordings do not change, so browsers may keep them for
      // a month; the sheets of page crops and the data may be rebuilt, so those are kept for a shorter time.
      { source: '/lab/whats-cookin/:dir(p|t|sf2|waves|icons)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }] },
      { source: '/lab/whats-cookin/thumbs/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/lab/whats-cookin/:dir(n|fts)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
    ];
  },
  async rewrites() {
    return [
      // Standalone lab pieces are plain static pages under public/lab/<name>/.
      { source: '/lab/house-of-the-heads-webcam', destination: '/lab/house-of-the-heads-webcam/index.html' },
      { source: '/lab/spore-meter', destination: '/lab/spore-meter/index.html' },
      { source: '/lab/whats-cookin', destination: '/lab/whats-cookin/index.html' },
    ];
  },
};

export default nextConfig;
