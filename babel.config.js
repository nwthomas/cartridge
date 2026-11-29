// Next.js (Turbopack) runs Babel automatically when this file exists. It's here only for
// StyleX: the plugin compiles stylex.create() calls to class names, and the PostCSS plugin
// (postcss.config.js) collects the CSS into src/app/globals.css.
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
