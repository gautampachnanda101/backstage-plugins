module.exports = require('@backstage/cli-module-eslint/config/factory')(__dirname, {
  overrides: [
    {
      // Test helpers are test code: they may import devDependencies.
      files: ['src/testUtils/**'],
      rules: { '@backstage/no-undeclared-imports': 'off' },
    },
  ],
});
