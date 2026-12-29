const { appendFile } = require('node:fs/promises');

module.exports = async function () {
  const { build } = await import('../scripts/build.mjs');
  const { version } = await build();
  process.env.PAGES_BUILD_ID = version;
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `build_id=${version}\n`);
  }
};
