import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Explicit imports keep all required GLBs in the frontend release.
import p_rpg from "./weaponModels/p_rpg.glb?url";
import p_shotgun from "./weaponModels/p_shotgun.glb?url";
import p_mini from "./weaponModels/p_mini.glb?url";
import p_snailgun from "./weaponModels/p_snailgun.glb?url";
import sentry3 from "./weaponModels/sentry3.glb?url";
import dispenser from "./weaponModels/dispenser.glb?url";
import p_glauncher from "./weaponModels/p_glauncher.glb?url";
import base from "./weaponModels/base.glb?url";
import pipebomb from "./weaponModels/pipebomb.glb?url";
import ngrenade from "./weaponModels/ngrenade.glb?url";
import mirv_grenade from "./weaponModels/mirv_grenade.glb?url";
import emp_grenade from "./weaponModels/emp_grenade.glb?url";
import p_nailgun from "./weaponModels/p_nailgun.glb?url";
import p_crowbar from "./weaponModels/p_crowbar.glb?url";
import p_spanner from "./weaponModels/p_spanner.glb?url";
import w_medkit from "./weaponModels/w_medkit.glb?url";
import p_smallshotgun from "./weaponModels/p_smallshotgun.glb?url";
import p_9mmhandgun from "./weaponModels/p_9mmhandgun.glb?url";
import detpack from "./weaponModels/detpack.glb?url";
import p_egon from "./weaponModels/p_egon.glb?url";
import napalm from "./weaponModels/napalm.glb?url";
import spy_grenade from "./weaponModels/spy_grenade.glb?url";
import p_knife from "./weaponModels/p_knife.glb?url";
import p_sniper from "./weaponModels/p_sniper.glb?url";
import p_medkit from "./weaponModels/p_medkit.glb?url";
import p_grenade from "./weaponModels/p_grenade.glb?url";

const urls = {
  p_rpg, p_shotgun, p_mini, p_snailgun, sentry3, dispenser, p_glauncher, base,
  pipebomb, ngrenade, mirv_grenade, emp_grenade, p_nailgun, p_crowbar, p_spanner, w_medkit, p_smallshotgun,
  p_9mmhandgun, detpack, p_egon, napalm, spy_grenade, p_knife, p_sniper, p_medkit, p_grenade,
};

// Original held models have different carrying angles. Pose them in display space.
// Model, roll, yaw, pitch, brightness.
const poses = {
  1: ["p_grenade"], 2: ["ngrenade"], 3: ["mirv_grenade"], 4: ["emp_grenade"],
  5: ["p_snailgun", 1.03, 1.05, .23, 1.9], 6: ["p_nailgun", 1],
  7: ["p_crowbar", 1], 8: ["p_spanner", 1], 9: ["w_medkit", 0, .75, .85, .55],
  10: ["p_smallshotgun", 1], 11: ["p_shotgun", 1.04, 1.08, .23, 1.9],
  12: ["p_rpg", 1.07, 1.04, .23, 1.9], 13: ["p_mini", -.56, 1.1, .23, 1.9],
  14: ["p_9mmhandgun", 1], 15: ["sentry3", 0, .6, .23, 1.9],
  16: ["dispenser", 0, .55, .23, 1.9],
  18: ["p_glauncher", 0, 0, 0, 1.9], 19: ["p_glauncher", 0, 0, 0, 1.9],
  20: ["detpack"], 21: ["p_egon", .22, 1.19, .23, 3],
  22: ["napalm"], 24: ["spy_grenade"], 25: ["p_knife", 1],
  26: ["p_sniper", 1], 27: ["p_sniper", 1], 28: ["p_sniper", 1],
  29: ["p_medkit", 2.96, .24, 1.98, .55],
};
const zAxis = new T.Vector3(0, 0, 1);
const yAxis = new T.Vector3(0, 1, 0);
const bounds = obj => new T.Box3().setFromObject(obj, true);
const size = obj => bounds(obj).getSize(new T.Vector3());

function release(root) {
  const materials = new Set();
  root.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    materials.add(o.material);
  });
  for (const m of materials) {
    m.map?.dispose();
    m.map?.image?.close?.();
    m.dispose();
  }
}

async function assemble(number) {
  const loader = new GLTFLoader();
  const load = name => loader.loadAsync(urls[name]);
  const [name, roll = 0, yaw = .75, pitch = .23, brightness = 1.05] = poses[number];
  const root = new T.Group();
  try {
    const gun = (await load(name)).scene;
    root.add(gun);
    if (name === "sentry3") {
      const base = (await load("base")).scene;
      base.position.y = -20;
      root.add(base);
    }
    if (name === "p_glauncher") {
      const bomb = await load("pipebomb");
      const ammo = bomb.scene;
      root.add(ammo);
      // The two original pipebomb skins are PBomb (yellow) and PBomb2 (blue).
      if (number === 19) {
        const blue = await bomb.parser.getDependency("material", 1);
        ammo.traverse(o => {
          if (o.isMesh) {
            o.material.map?.dispose();
            o.material.dispose();
            o.material = blue;
          }
        });
      }
      gun.rotation.set(.23, 1.1, 0);
      gun.rotateOnWorldAxis(zAxis, 1);
      gun.position.sub(bounds(gun).getCenter(new T.Vector3()));
      const width = size(gun).x;
      ammo.rotation.set(.32, 1.28, -.24);
      ammo.scale.setScalar(.24 * width / Math.max(...size(ammo).toArray()));
      ammo.position.sub(bounds(ammo).getCenter(new T.Vector3()));
      ammo.position.add(new T.Vector3(.32 * width, -.19 * width, 0));
    }
    root.traverse(o => {
      if (!o.isMesh) return;
      const material = o.material;
      material.side = T.DoubleSide;
      material.metalness = 0;
      material.roughness = .72;
      material.color.multiplyScalar(brightness);
      material.emissive?.setRGB(.018, .022, .03);
    });
    root.rotation.set(pitch, yaw, -.08);
    root.rotateOnWorldAxis(zAxis, roll);
    return root;
  } catch (error) {
    release(root);
    throw error;
  }
}

export function createViewer(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 2000);
  scene.add(new T.HemisphereLight(0xffffff, 0x9cb2de, 2.1));
  for (const [x,y,z,color,power] of [[4,8,5,0xffedd5,2],[-5,4,-3,0x91cbff,3]]) {
    const light = new T.DirectionalLight(color, power);
    light.position.set(x,y,z);
    scene.add(light);
  }
  let model, revision = 0, angle = 0, frame = 0;
  const initial = new T.Quaternion();
  function draw() {
    frame = 0;
    if (!model) return;
    model.quaternion.copy(initial);
    model.rotateOnWorldAxis(yAxis, angle);
    const box = bounds(model);
    const extent = box.getSize(new T.Vector3());
    const center = box.getCenter(new T.Vector3());
    const ratio = canvas.width / canvas.height;
    camera.top = Math.max(extent.y, extent.x / ratio) * .56;
    camera.bottom = -camera.top;
    camera.right = camera.top * ratio;
    camera.left = -camera.right;
    camera.position.set(center.x, center.y, 500);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (model) {
      scene.remove(model);
      release(model);
      model = null;
    }
  }
  return {
    async select(id) {
      const request = ++revision;
      clear();
      const next = await assemble(Number(id.slice(7)));
      if (revision !== request) return release(next);
      model = next;
      scene.add(model);
      initial.copy(model.quaternion);
      angle = 0;
      draw();
    },
    rotate(delta) {
      angle += delta;
      if (!frame) frame = requestAnimationFrame(draw);
    },
    reset() {
      angle = 0;
      if (!frame) frame = requestAnimationFrame(draw);
    },
    dispose() {
      revision++;
      clear();
      renderer.dispose();
    },
  };
}
