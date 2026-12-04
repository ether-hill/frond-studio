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
    ];
  },
  async rewrites() {
    return [
      // Standalone lab pieces are plain static pages under public/lab/<name>/.
      { source: '/lab/house-of-the-heads-webcam', destination: '/lab/house-of-the-heads-webcam/index.html' },
      { source: '/lab/spore-meter', destination: '/lab/spore-meter/index.html' },
    ];
  },
};

export default nextConfig;
