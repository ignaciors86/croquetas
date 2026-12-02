const fs = require('fs');
const path = require('path');
const croquetas26 = require('./lib/croquetas26/sections.json');

const normalizeId = (id) => id.toLowerCase().replace(/\s+/g, '-');

// Los enlaces antiguos de las Croquetas 25 (/boda, /silos, ...) ahora viven en
// /croquetas-25/<colección>. Se calculan en el build a partir de public/tracks.
const legacyCroquetas25Redirects = () => {
  const tracksDir = path.join(__dirname, 'public', 'tracks');
  if (!fs.existsSync(tracksDir)) return [];
  const reserved = new Set([
    'croquetas-25', 'api', 'test', 'tracks', 'fonts', 'audio', 'public', '_next',
    ...croquetas26.sections.map((s) => s.slug),
  ]);
  return fs
    .readdirSync(tracksDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => normalizeId(d.name))
    .filter((id) => /^[a-z0-9-]+$/.test(id) && !reserved.has(id))
    .map((id) => ({
      source: `/${id}`,
      destination: `/croquetas-25/${id}`,
      permanent: false,
    }));
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
  async redirects() {
    return legacyCroquetas25Redirects();
  },
};

module.exports = nextConfig;
