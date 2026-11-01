/** @type {import('next').NextConfig} */

module.exports = {
  env: { NEXT_PUBLIC_SITE_VERSION: require("./package.json").version },
  async rewrites() {
    const adminRewrite = { source: "/admin", destination: "/admin/index.html" };
    // beforeFiles runs ahead of public/, so a team's picture wins over a starter file of the same path.
    if (process.env.SPRINT_CONTENT_DIR) {
      return {
        beforeFiles: [{ source: "/uploads/:path*", destination: "/team-uploads/:path*" }],
        afterFiles: [adminRewrite],
        fallback: [],
      };
    }
    return [adminRewrite];
  },
};
