"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..", "..");
const converter = fs.readFileSync(path.join(root, "scripts", "convert-goldsrc-bsp-to-glb.py"), "utf8");
const worker = fs.readFileSync(path.join(root, "assets", "js", "pickup-replay-worker.js"), "utf8");
const renderer = fs.readFileSync(path.join(root, "assets", "js", "pickup-replay.js"), "utf8");

test("BSP converter exports model-lump face ranges as named GLB nodes", () => {
  assert.match(converter, /LUMP_MODELS = 14/);
  assert.match(converter, /"name": "worldspawn" if not models else f"\*\{len\(models\)\}"/);
  assert.match(converter, /face_models\[face_index\] = model_index/);
  assert.match(converter, /"nodes": nodes/);
  assert.match(converter, /"goldsrcModel": name/);
});

test("BSP converter exports resolved GoldSrc beam entities for replay maps", () => {
  assert.match(converter, /def extract_entity_beams\(data, lump\):/);
  assert.match(converter, /"env_beam", "env_laser", "env_lightning"/);
  assert.match(converter, /"goldsrcBeams": entity_beams/);
  assert.match(renderer, /gltf\?\.userData\?\.goldsrcBeams/);
  assert.match(renderer, /THREE\.AdditiveBlending/);
  assert.match(renderer, /buildMapBeams\(gltf\)/);
  assert.match(converter, /"syncTargets": sorted\(sync_targets\)/);
  assert.match(renderer, /BEAM_CONTROLLER_CLASSES\.has\(brush\?\.classname\)/);
  assert.match(renderer, /visual\.visible = visual\.userData\.startsOn \? controllersAtBase : !controllersAtBase/);
});

test("BSP converter exports GoldSrc skyboxes and pickup replay loads all six faces", () => {
  assert.match(converter, /def extract_sky_name\(entities\):/);
  assert.match(converter, /def parse_tga_png\(path\):/);
  assert.match(converter, /"goldsrcSky": \{/);
  assert.match(renderer, /new THREE\.CubeTextureLoader\(\)/);
  assert.match(renderer, /gltf\?\.userData\?\.goldsrcSky/);
  assert.match(renderer, /buildMapSky\(gltf\)/);
});

test("pickup replay renders bounded and trigger-aware GoldSrc entity lighting", () => {
  assert.match(renderer, /gltf\?\.userData\?\.goldsrcEntities/);
  assert.match(renderer, /const MAX_ACTIVE_MAP_LIGHTS = 24/);
  assert.match(renderer, /new THREE\.PointLight/);
  assert.match(renderer, /new THREE\.SpotLight/);
  assert.match(renderer, /entity\?\.classname === "light_environment"/);
  assert.match(renderer, /LIGHT_STYLE_PATTERNS\[style\]/);
  assert.match(renderer, /controllersAtBase/);
  assert.match(renderer, /definition\.linkedBeams\.some\(beam => beam\.visible\)/);
  assert.match(renderer, /visual\.userData\.syncTargets = syncTargets/);
  // Exercise the intensity limits for both switch-controlled and ambient lights.
  const intensity = renderer.match(/const isGlow = entity\.classname[\s\S]*?const baseIntensity = [^;]+;/);
  assert.ok(intensity);
  const evaluate = vm.runInNewContext(
    "((entity, brightness) => {" + intensity[0] + " return baseIntensity; })",
    { THREE: { MathUtils: { clamp: (value, min, max) => Math.max(min, Math.min(max, value)) } } }
  );
  const button = { classname: "light", targetname: "switchlight" };
  assert.equal(evaluate(button, 1), 335);
  assert.equal(evaluate(button, 100), 800);
  assert.equal(evaluate({ classname: "light", style: "32" }, 1000), 2670);
  assert.equal(evaluate({ classname: "light" }, 1000), 45);
  assert.equal(evaluate({ classname: "env_glow" }, 120), 10);
  assert.match(renderer, /buildMapLights\(gltf\)/);
  assert.match(renderer, /updateMapLights\(\)/);
  assert.match(renderer, /renderer\.toneMappingExposure = 1\.4/);
  assert.match(renderer, /1\.8 \+ brightness \/ 600/);
  assert.match(renderer, /2\.2 \+ brightness \/ 1000/);
});

test("BSP converter archives the complete entity lump for future replay features", () => {
  assert.match(converter, /"goldsrcEntityArchiveVersion": 1/);
  assert.match(converter, /"goldsrcEntityLump": goldsrc_entity_lump/);
  assert.match(converter, /"goldsrcEntities": goldsrc_entities/);
  assert.match(converter, /"entityCount": len\(entities\)/);
});

test("worker parses and transfers sparse brushes in schema 4 and later", async () => {
  const context = vm.createContext({ self: {} });
  vm.runInContext(worker, context);
  // Non-brush streams are empty. Use their schema headers so only brush data varies.
  const header = name => vm.runInContext(name + ".join(',')", context) + "\n";
  const files = {
    roster: "session_id\n", events: "time_ms\n", projectiles: "projectile_id\n", objectives: "objective_id\n",
    renderModels: "model_id,kind,path,first_seen_ms\n",
    projectileDefs: "projectile_id,entity,owner_session,classname,model_id,spawned_ms\n",
    objectiveDefs: "objective_id,entity,classname,model_id,targetname,base_x,base_y,base_z,base_yaw,first_seen_ms\n",
    buildableDefs: header("BUILDABLE_DEFS_COLUMNS"), buildables: header("BUILDABLES_COLUMNS"),
    entityDefs: header("ENTITY_DEFS_COLUMNS"), entities: header("ENTITIES_COLUMNS"),
    entityCensus: header("ENTITY_CENSUS_COLUMNS"), entityMeta: header("ENTITY_META_COLUMNS"),
    sceneEvents: header("SCENE_EVENTS_COLUMNS"),
    brushDefs: "brush_id,entity,classname,model,targetname,target,spawnflags,first_seen_ms\n7,101,func_door,*12,door_a,,0,0\n",
    brushes: "snapshot,time_ms,brush_id,active,x,y,z,vx,vy,vz,pitch,yaw,roll,avel_pitch,avel_yaw,avel_roll,effects,solid,movetype,rendermode,renderamt,renderfx,render_r,render_g,render_b\n" +
      "1,0,7,1,0,0,0,0,0,0,0,0,0,0,0,0,0,1,7,0,0,0,255,255,255\n" +
      "9,1500,7,1,32,0,0,0,0,0,0,0,0,0,0,0,0,1,7,0,0,0,255,255,255\n"
  };
  for (const version of [3, 4, 5, 6, 7]) {
    files.players = header(version === 7 ? "PLAYERS_V7_COLUMNS" : "PLAYERS_V3_COLUMNS");
    const result = await context.loadTelemetry(files, version);
    assert.equal(result.brushes.length, version === 3 ? 0 : 1);
    if (version === 3) continue;
    const [track] = result.brushes;
    assert.equal(result.brushDefinitions[0].model, "*12");
    assert.equal(track.brushId, 7);
    assert.equal(track.stride, 23);
    assert.equal(track.frames.length, 46);
    assert.deepEqual([...track.frames.slice(23, 26)], [1.5, 1, 32]);
    assert.ok(context.transferFor(result).includes(track.frames.buffer));
  }
  const invalid = files.brushDefs.replace("*12", "12");
  await assert.rejects(context.loadBrushDefinitions({ text: invalid }), /Invalid brush definition/);
});

test("renderer binds brush IDs to submodel nodes and seeks sparse tracks deterministically", () => {
  assert.match(renderer, /nodes\.get\(track\.definition\?\.model\)/);
  assert.match(renderer, /trackFrame\(track, time, true, Number\.POSITIVE_INFINITY\)/);
  assert.match(renderer, /span > 0\.25 && !moving/);
  assert.match(renderer, /track\.node\.position\.set\(frame\.x, frame\.z, -frame\.y\)/);
  assert.match(renderer, /track\.node\.visible = Boolean\(frame\?\.active/);
  const scene = renderer.match(/function updateScene\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(scene, /updateBuildables\(\);[\s\S]*updateBrushes\(\);[\s\S]*updateMapLights\(\);/);
  assert.match(renderer, /new Worker\("\/assets\/js\/pickup-replay-worker\.js\?v=[^"]+"\)/);

  const helpers = ["trackFrame", "value", "angle", "brushSnapshot"].map(name =>
    renderer.match(new RegExp("function " + name + "\\([^]*?\\n\\}"))[0]
  );
  const snapshot = vm.runInNewContext(helpers.join("\n") + "\nbrushSnapshot", {
    THREE: { MathUtils: { lerp: (a, b, t) => a + t * (b - a) } }
  });
  const track = { stride: 23, frames: new Float32Array(46) };
  track.frames.set([0, 1, 10]);
  track.frames.set([2, 1, 30], 23);
  assert.equal(snapshot(track, 12).x, 30, "last state persists after the final sample");
  assert.equal(snapshot(track, 1).x, 10, "rewinding keeps a stationary door still between sparse samples");
  track.frames[5] = 10;
  assert.equal(snapshot(track, 1).x, 20, "a moving door interpolates across the interval");
});
