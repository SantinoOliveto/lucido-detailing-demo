// Saca los logos de Khronos del CarConcept (CC-BY 4.0) antes de comprimirlo.
// El logo vive en una textura que varios materiales usan como emisiva (rines,
// espejos, frenos) o como color (patente), y otra textura del costado de las
// cubiertas trae dos logos más. Se quitan esas texturas de los slots y se
// dejan colores lisos. Uso: npm run model (lee assets-src/, escribe en tmp).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read('assets-src/CarConcept.glb');
const root = doc.getRoot();

for (const m of root.listMaterials()) {
  const name = m.getName();
  if (name === 'Tireside') {
    m.setBaseColorTexture(null).setBaseColorFactor([0.09, 0.09, 0.09, 1]);
  }
  if (name === 'License') {
    m.setBaseColorTexture(null).setBaseColorFactor([0.06, 0.06, 0.06, 1]);
  }
  const emissive = m.getEmissiveTexture();
  if (emissive && emissive.getSize()?.[0] === 512 && emissive.getSize()?.[1] === 128) {
    m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  }
}

await doc.transform(prune());
await io.write('assets-src/car-clean.glb', doc);
console.log('ok: assets-src/car-clean.glb');
