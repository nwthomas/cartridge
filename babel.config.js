// Only for StyleX: compiles stylex.create() to class names (CSS collected by postcss.config.js).
const path = require("node:path");

module.exports = {
  presets: ["next/babel"],
  plugins: [
    [
      "@stylexjs/babel-plugin",
      {
        dev: process.env.NODE_ENV === "development",
        runtimeInjection: false,
        enableInlinedConditionalMerge: true,
        treeshakeCompensation: true,
        unstable_moduleResolution: { type: "commonJS", rootDir: path.resolve(__dirname) },
      },
    ],
  ],
};
