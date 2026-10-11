/** @type {import('next').NextConfig} */

module.exports = {
  env: { NEXT_PUBLIC_SITE_VERSION: require("./package.json").version },
  async rewrites() {
    return [
      {
        source: "/admin",
        destination: "/admin/index.html",
      },
    ];
  },
};
