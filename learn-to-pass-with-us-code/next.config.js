/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Hero car photo is local (public/car.jpg). No remote images needed.
    remotePatterns: [],
  },
};

module.exports = nextConfig;
