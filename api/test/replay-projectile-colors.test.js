const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = relativePath => fs.readFileSync(path.join(root, relativePath), "utf8");

function activeGlbMaterials(relativePath) {
  const buffer = fs.readFileSync(path.join(root, relativePath));
  let json;
  for (let offset = 12; offset < buffer.length;) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    if (type === "JSON") {
      json = JSON.parse(
        buffer.subarray(offset + 8, offset + 8 + length)
          .toString("utf8")
          .replace(/\0/g, "")
          .trim()
      );
    }
    offset += 8 + length;
  }
  assert.ok(json, `${relativePath} must contain GLB JSON`);
  return (json.meshes || []).flatMap(mesh => mesh.primitives || [])
    .map(primitive => String(json.materials?.[primitive.material]?.name || "").toLowerCase());
}

test("pickup and speedrun replays use the same launcher projectile colors", () => {
  const pickup = read("assets/js/replay-projectile-visuals.js");
  const speedrun = read("assets/js/speedrun-replay.js");

  for (const source of [pickup, speedrun]) {
    assert.match(
      source,
      /key:\s*"pipe-yellow",\s*classnames:\s*\["tf_gl_pipebomb"\][^\n]+pipebomb_yellow_variant/
    );
    assert.match(
      source,
      /key:\s*"pipe-blue",\s*classnames:\s*\["tf_gl_grenade"\][^\n]+pipebomb_blue_variant/
    );
  }
});

test("both replay renderers load the same versioned classifier and honor the launcher class", () => {
  const imports = ["pickup-replay.js", "pickup-replay-v2.js"].map(file => {
    const specifier = read("assets/js/" + file).match(/from "(\.\/replay-projectile-visuals\.js\?v=[^"]+)"/);
    assert.ok(specifier, file + " needs a versioned projectile module");
    return specifier[1];
  });
  assert.equal(imports[0], imports[1]);
  const classifier = read("assets/js/replay-projectile-visuals.js")
    .replace(/^import .*$/gm, "").replace(/^export /gm, "");
  const classify = require("node:vm").runInNewContext(classifier + "\nreplayProjectileDefinition");
  const model = "models/pipebomb.mdl";
  assert.equal(classify({ model, classname: "tf_gl_pipebomb", ownerWeapon: 18 }).key, "pipe-yellow");
  assert.equal(classify({ model, classname: "tf_gl_grenade", ownerWeapon: 19 }).key, "pipe-blue");
});

test("shared pipebomb model cannot override launcher entity class", () => {
  const pickup = read("assets/js/replay-projectile-visuals.js");
  const speedrun = read("assets/js/speedrun-replay.js");

  assert.match(
    pickup,
    /definition\.classnames\.includes\(classname\)[\s\S]+model !== "models\/pipebomb\.mdl"/
  );
  assert.match(
    speedrun,
    /def\.classnames\.some\([\s\S]+model === "models\/pipebomb\.mdl"\) continue/
  );
});

test("yellow pipebomb GLB does not render the blue remap primitive", () => {
  const yellowMaterials = activeGlbMaterials("assets/models/pipebomb_yellow.glb");
  const blueMaterials = activeGlbMaterials("assets/models/pipebomb_blue.glb");

  assert.ok(yellowMaterials.includes("remap_pbomb.bmp"));
  assert.ok(!yellowMaterials.includes("remap_pbomb2.bmp"));
  assert.ok(blueMaterials.includes("remap_pbomb2.bmp"));
});
