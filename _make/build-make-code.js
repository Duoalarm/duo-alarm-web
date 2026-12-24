/* Složí kód pro moduly Make Code: core.js + entry-*.js → _make/out/*.js
   Spuštění:  node _make/build-make-code.js */
const fs = require("fs");
const path = require("path");
const dir = __dirname;
const core = fs.readFileSync(path.join(dir, "core.js"), "utf8");
fs.mkdirSync(path.join(dir, "out"), { recursive: true });
for (const name of ["slots", "validate", "book"]) {
  const entry = fs.readFileSync(path.join(dir, `entry-${name}.js`), "utf8");
  const code = `${core}\n/* ===== ${name} ===== */\n${entry}`;
  fs.writeFileSync(path.join(dir, "out", `${name}.js`), code, "utf8");
  console.log(`✓ _make/out/${name}.js (${code.length} znaků)`);
}
