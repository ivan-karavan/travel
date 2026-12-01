module.exports = async function () {
  const { build } = await import('../scripts/build.mjs');
  await build();
};
